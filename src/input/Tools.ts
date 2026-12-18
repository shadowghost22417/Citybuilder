import * as THREE from 'three';
import { roadLine } from '../roads/Roads';
import { blockCost, blockSize, bulldoze, canPlaceBlock, canPlaceRoad, canPlaceService, canZone, placeBlock, placeRoads, placeService, roadCost, setOneway, setZone } from '../world/Actions';
import { BLOCK_INFO, BULLDOZE_COST, BlockId, ONEWAY_COST, ROAD_INFO, RoadType, SERVICE_INFO, ServiceKind, ZONE_INFO, Zone, idx, inBounds } from '../world/constants';
import { buildMikrorayon, planMikrorayon } from '../zones/Mikrorayon';
import type { World } from '../world/World';
import { TRANSIT_INFO, TransitMode, canPlaceStop, createLine, defaultVehicles, lineCost, routeLine } from '../sim/Transit';
import type { PreviewRenderer } from '../render/PreviewRenderer';
import type { CameraController } from '../render/CameraController';
import { createDistrict, districtById, paintDistrict, removeDistrict } from '../sim/Districts';

export type ToolId =
  | { type: 'select' }
  | { type: 'road'; road: RoadType }
  | { type: 'zone'; zone: Zone }
  | { type: 'bulldoze' }
  | { type: 'service'; service: ServiceKind }
  | { type: 'block'; block: BlockId }
  | { type: 'mikrorayon' }
  | { type: 'oneway' }
  | { type: 'line'; mode: TransitMode }
  | { type: 'district'; action: 'new' | 'paint' | 'erase' };

export const toolKey = (t: ToolId): string => {
  switch (t.type) {
    case 'road': return `road:${t.road}`;
    case 'zone': return `zone:${t.zone}`;
    case 'service': return `service:${t.service}`;
    case 'block': return `block:${t.block}`;
    case 'line': return `line:${t.mode}`;
    case 'district': return `district:${t.action}`;
    default: return t.type;
  }
};

function rect(x0: number, z0: number, x1: number, z1: number): [number, number][] {
  const out: [number, number][] = [];
  for (let z = Math.min(z0, z1); z <= Math.max(z0, z1); z++) for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++) if (inBounds(x, z)) out.push([x, z]);
  return out;
}

export class Tools {
  tool: ToolId = { type: 'select' };
  /** Long panel blocks run along x, or along z when rotated (R). */
  rotated = false;
  private start: { x: number; z: number } | null = null;
  private hover: { x: number; z: number } | null = null;
  private raycaster = new THREE.Raycaster();
  private plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private mouse = new THREE.Vector2();
  private downPos = { x: 0, y: 0 };
  private touch = false;
  /** Touch: single buildings are previewed by the first tap and built by a second tap (or ✓). */
  pending: { x: number; z: number } | null = null;
  /** Stops of the transit line being drawn. */
  draft: number[] = [];
  /** District that "Bezirk erweitern" paints into when the drag starts outside any district. */
  activeDistrict = 0;
  onSelect: (x: number, z: number, ndc: THREE.Vector2) => void = () => {};
  onChange: () => void = () => {};

  constructor(
    private world: World,
    private dom: HTMLElement,
    private cam: CameraController,
    private preview: PreviewRenderer,
    public tooltip: HTMLElement,
  ) {
    dom.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch' && (this.cam.touchCount > 1 || this.cam.gestureUsed)) return;
      this.move(e);
    });
    dom.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      this.touch = e.pointerType === 'touch';
      // Second finger of a gesture: the camera takes over.
      if (this.touch && this.cam.touchCount > 1) return;
      this.downPos = { x: e.clientX, y: e.clientY };
      const c = this.cellAt(e);
      if (this.touch) this.move(e);
      const t = this.tool.type;
      if (c && t !== 'select' && t !== 'service' && t !== 'block' && t !== 'line') this.start = c;
    });
    window.addEventListener('pointerup', (e) => {
      if (e.button !== 0) return;
      if (e.target !== dom && !this.start) return;
      if (e.pointerType === 'touch' && this.cam.gestureUsed) {
        this.start = null;
        this.refresh();
        return;
      }
      this.up(e);
    });
    window.addEventListener('keydown', (e) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
      if (e.key.toLowerCase() === 'r') this.rotate();
      if (e.key === 'Enter') this.confirm();
    });
    dom.addEventListener('pointerleave', (e) => {
      if (e.pointerType === 'touch') return; // keep the preview visible after lifting the finger
      this.hover = null;
      if (!this.start) this.refresh();
    });
    cam.onGestureStart = () => {
      this.start = null;
      this.refresh();
    };
    // Tap-only tools leave one-finger dragging to the camera.
    cam.oneFingerPan = () => ['select', 'service', 'block', 'line'].includes(this.tool.type);
  }

  /** Whether a ✓ button makes sense right now. */
  canConfirm(): boolean {
    return !!this.pending || (this.tool.type === 'line' && this.draft.length >= 2);
  }

  rotate(): void {
    this.rotated = !this.rotated;
    this.refresh();
  }

  /** Builds the previewed single building (touch ✓ button). */
  confirm(): void {
    if (this.tool.type === 'line') return this.finishLine();
    if (!this.pending) return;
    this.hover = this.pending;
    this.placeSingle();
    this.refresh();
  }

  /** Abort the current drag / preview / line, back to the info tool if nothing is pending. */
  cancel(): void {
    if (this.pending || this.start || this.draft.length) {
      this.pending = null;
      this.draft = [];
      this.start = null;
      this.refresh();
      this.onChange();
      return;
    }
    this.setTool({ type: 'select' });
  }

  private finishLine(): void {
    const t = this.tool;
    if (t.type !== 'line') return;
    const r = createLine(this.world, t.mode, this.draft);
    if (!r.ok) this.world.events.emit('notify', { text: r.message ?? 'Linie nicht möglich', kind: 'warn' });
    else {
      this.world.events.emit('notify', { text: `${TRANSIT_INFO[t.mode].icon} Linie ${r.line!.id} eröffnet (${r.line!.stops.length} Haltestellen, ${r.line!.vehicles} Fahrzeuge)`, kind: 'good' });
      this.draft = [];
    }
    this.refresh();
    this.onChange();
  }

  private lineTap(): void {
    const t = this.tool;
    if (t.type !== 'line' || !this.hover) return;
    const i = idx(this.hover.x, this.hover.z);
    if (!canPlaceStop(this.world, t.mode, i)) {
      this.world.events.emit('notify', { text: t.mode === 'metro' ? 'Metro-Stationen auf Straßen setzen' : 'Haltestellen nur auf Straßen (nicht Autobahn)', kind: 'warn' });
      return;
    }
    if (this.draft.length >= 2 && i === this.draft[0]) return this.finishLine();
    const k = this.draft.indexOf(i);
    if (k >= 0 && k === this.draft.length - 1) this.draft.pop(); // tap the last stop again = undo
    else if (k < 0) this.draft.push(i);
    this.refresh();
    this.onChange();
  }

  private placeSingle(): void {
    const t = this.tool;
    if (!this.hover) return;
    if (t.type === 'service') {
      const o = this.serviceOrigin(t.service, this.hover);
      placeService(this.world, t.service, o.x, o.z);
    } else if (t.type === 'block') {
      const o = this.blockOrigin(t.block, this.hover);
      placeBlock(this.world, t.block, o.x, o.z, this.rotated);
    }
    this.pending = null;
    this.onChange();
  }

  setTool(t: ToolId): void {
    this.tool = t;
    this.start = null;
    this.pending = null;
    this.draft = [];
    this.refresh();
    this.onChange();
  }

  private cellAt(e: PointerEvent | MouseEvent): { x: number; z: number } | null {
    const r = this.dom.getBoundingClientRect();
    this.mouse.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    this.raycaster.setFromCamera(this.mouse, this.cam.camera);
    const p = new THREE.Vector3();
    if (!this.raycaster.ray.intersectPlane(this.plane, p)) return null;
    const x = Math.floor(p.x);
    const z = Math.floor(p.z);
    return inBounds(x, z) ? { x, z } : null;
  }

  private move(e: PointerEvent): void {
    this.hover = this.cellAt(e);
    // On touch the finger would hide the tooltip: show it above the finger instead.
    const touch = e.pointerType === 'touch';
    this.tooltip.style.left = `${Math.min(window.innerWidth - 260, Math.max(8, e.clientX + (touch ? -110 : 16)))}px`;
    this.tooltip.style.top = `${Math.max(8, e.clientY + (touch ? -90 : 16))}px`;
    this.refresh();
  }

  private serviceOrigin(kind: ServiceKind, h: { x: number; z: number }) {
    const info = SERVICE_INFO[kind];
    return { x: h.x - Math.floor((info.w - 1) / 2), z: h.z - Math.floor((info.d - 1) / 2) };
  }

  private blockOrigin(id: BlockId, h: { x: number; z: number }) {
    const { w, d } = blockSize(id, this.rotated);
    return { x: h.x - Math.floor((w - 1) / 2), z: h.z - Math.floor((d - 1) / 2), w, d };
  }

  /** Cells affected by the current drag (or hover). */
  private cells(): [number, number][] {
    const h = this.hover;
    const s = this.start ?? h;
    if (!h || !s) return [];
    switch (this.tool.type) {
      case 'road':
      case 'oneway': return roadLine(s.x, s.z, h.x, h.z);
      case 'zone':
      case 'mikrorayon':
      case 'district':
      case 'bulldoze': return rect(s.x, s.z, h.x, h.z);
      default: return [];
    }
  }

  refresh(): void {
    const w = this.world;
    const t = this.tool;
    let text = '';
    const out: { x: number; z: number; ok: boolean; color?: number }[] = [];
    if (t.type === 'road') {
      const cells = this.cells();
      for (const [x, z] of cells) out.push({ x, z, ok: canPlaceRoad(w, idx(x, z), t.road) || w.road[idx(x, z)] === t.road, color: 0x9ad0ff });
      if (cells.length) text = `${ROAD_INFO[t.road as 1].name}: ${cells.length} Felder · ${roadCost(w, cells, t.road).toLocaleString('de-DE')} €`;
    } else if (t.type === 'line') {
      const info = TRANSIT_INFO[t.mode];
      const route = this.draft.length >= 2 ? routeLine(w, t.mode, this.draft) : null;
      if (route) for (const c of route.path) out.push({ x: c % w.size, z: (c / w.size) | 0, ok: true, color: 0x9ad0ff });
      for (const s of this.draft) out.push({ x: s % w.size, z: (s / w.size) | 0, ok: true, color: 0xffffff });
      if (this.hover) out.push({ x: this.hover.x, z: this.hover.z, ok: canPlaceStop(w, t.mode, idx(this.hover.x, this.hover.z)), color: 0xffffff });
      const confirmHint = this.touch ? '✓' : 'Enter / ✓';
      if (this.draft.length === 0) text = `${info.icon} ${info.name}-Linie: Haltestellen nacheinander auf Straßen antippen`;
      else if (this.draft.length === 1) text = `${info.icon} Haltestelle 1 gesetzt – nächste antippen`;
      else if (!route) text = `${info.icon} Keine Verbindung zwischen den Haltestellen – letzte nochmal antippen = entfernen`;
      else {
        const cost = lineCost(w, t.mode, this.draft, route.path, defaultVehicles(t.mode, route.path.length));
        text = `${info.icon} ${this.draft.length} Haltestellen · ${route.path.length} Felder Rundkurs · ${cost.toLocaleString('de-DE')} € · ${confirmHint} = fertig`;
      }
    } else if (t.type === 'oneway') {
      const cells = this.cells();
      for (const [x, z] of cells) {
        const r = w.road[idx(x, z)];
        out.push({ x, z, ok: r !== RoadType.None && r !== RoadType.Highway, color: 0xffd27a });
      }
      text = cells.length > 1 ? `Einbahnstraße in Zugrichtung · ${ONEWAY_COST} €/Feld · gleiche Richtung nochmal = aufheben` : 'Einbahnstraße: in Fahrtrichtung über Straßen ziehen';
    } else if (t.type === 'zone') {
      const color = t.zone === Zone.None ? 0xffffff : ZONE_INFO[t.zone as 1].color;
      const cells = this.cells();
      for (const [x, z] of cells) out.push({ x, z, ok: canZone(w, idx(x, z)), color });
      if (cells.length) text = t.zone === Zone.None ? 'Zone entfernen' : `${ZONE_INFO[t.zone as 1].name} – nur bis 3 Felder neben Straßen`;
    } else if (t.type === 'district') {
      const cells = this.cells();
      const target = this.paintTarget();
      const color = t.action === 'erase' ? 0xffffff : target?.color ?? 0xffffff;
      for (const [x, z] of cells) out.push({ x, z, ok: t.action === 'erase' || w.terrain[idx(x, z)] === 0, color });
      if (t.action === 'new') text = cells.length > 1 ? 'Neuer Bezirk: Rechteck loslassen = gründen' : 'Neuer Bezirk: Rechteck über das Viertel ziehen';
      else if (t.action === 'paint') text = target ? `Bezirk „${target.name}“ erweitern: Rechteck ziehen` : 'Bezirk erweitern: in einem Bezirk beginnen und ziehen';
      else text = 'Bezirksgrenzen entfernen: Rechteck ziehen';
    } else if (t.type === 'bulldoze') {
      const cells = this.cells();
      for (const [x, z] of cells) out.push({ x, z, ok: true, color: 0xff9a3a });
      if (cells.length) text = `Abriss (${BULLDOZE_COST} € pro Feld)`;
    } else if (t.type === 'service' && this.hover) {
      const info = SERVICE_INFO[t.service];
      const o = this.serviceOrigin(t.service, this.hover);
      const check = canPlaceService(w, t.service, o.x, o.z);
      for (let dz = 0; dz < info.d; dz++) for (let dx = 0; dx < info.w; dx++) out.push({ x: o.x + dx, z: o.z + dz, ok: check.ok, color: 0xffe08a });
      text = `${info.name}: ${info.cost.toLocaleString('de-DE')} € · Unterhalt ${info.upkeep} €/Monat${check.ok ? '' : ' – ' + check.reason}`;
    } else if (t.type === 'block' && this.hover) {
      const info = BLOCK_INFO[t.block];
      const o = this.blockOrigin(t.block, this.hover);
      const check = canPlaceBlock(w, t.block, o.x, o.z, this.rotated);
      for (let dz = 0; dz < o.d; dz++) for (let dx = 0; dx < o.w; dx++) out.push({ x: o.x + dx, z: o.z + dz, ok: check.ok, color: 0xe8d9b0 });
      text = `${info.name} (${info.floors} Etagen, ${info.capacity} Bewohner): ${blockCost(w, t.block, inBounds(o.x, o.z) ? idx(o.x, o.z) : -1).toLocaleString('de-DE')} € · ${this.touch ? '↻' : 'R'} = drehen${check.ok ? '' : ' – ' + check.reason}`;
    } else if (t.type === 'mikrorayon' && this.hover) {
      const s = this.start ?? this.hover;
      const layout = planMikrorayon(w, s.x, s.z, this.hover.x, this.hover.z);
      if (!this.start) {
        out.push({ x: this.hover.x, z: this.hover.z, ok: true, color: 0xe8d9b0 });
        text = 'Mikrorayon: Rechteck ziehen (mind. 12×12 Felder)';
      } else {
        for (const it of layout.items) {
          if (it.type === 'road') out.push({ x: it.x, z: it.z, ok: true, color: 0x9ad0ff });
          else {
            const size = it.type === 'block' ? blockSize(it.id, it.rotated) : { w: SERVICE_INFO[it.kind].w, d: SERVICE_INFO[it.kind].d };
            const color = it.type === 'block' ? 0xe8d9b0 : it.kind === 'park' ? 0x6fcf6f : 0xc9a0ff;
            for (let dz = 0; dz < size.d; dz++) for (let dx = 0; dx < size.w; dx++) out.push({ x: it.x + dx, z: it.z + dz, ok: true, color });
          }
        }
        text = layout.ok
          ? `Mikrorayon: ${layout.residents.toLocaleString('de-DE')} Bewohner · Schule, Kaufhalle, Parks · ${layout.cost.toLocaleString('de-DE')} €`
          : layout.reason ?? 'Kein Platz für Wohnblöcke';
        if (!layout.ok) for (const c of out) c.ok = false;
        if (!layout.ok && out.length === 0) out.push({ x: this.hover.x, z: this.hover.z, ok: false });
      }
    } else if (t.type === 'select' && this.hover) {
      out.push({ x: this.hover.x, z: this.hover.z, ok: true, color: 0xffffff });
    }
    if (this.touch && this.pending && (t.type === 'service' || t.type === 'block') && text) text += ' · nochmal tippen oder ✓ = bauen';
    this.preview.show(out);
    this.tooltip.textContent = text;
    this.tooltip.style.display = text ? 'block' : 'none';
  }

  /** District the current drag paints into ("erweitern": the one under the drag start, else the last used one). */
  private paintTarget() {
    const t = this.tool;
    if (t.type !== 'district' || t.action !== 'paint') return undefined;
    const s = this.start ?? this.hover;
    const under = s ? this.world.district[idx(s.x, s.z)] : 0;
    return districtById(this.world, under || this.activeDistrict);
  }

  private applyDistrict(action: 'new' | 'paint' | 'erase', cells: [number, number][]): void {
    const w = this.world;
    if (action === 'erase') {
      paintDistrict(w, cells, 0);
    } else {
      let d = action === 'paint' ? this.paintTarget() : undefined;
      const created = !d;
      if (!d) d = createDistrict(w) ?? undefined;
      if (!d) {
        w.events.emit('notify', { text: 'Maximal 24 Bezirke möglich.', kind: 'warn' });
        return;
      }
      const n = paintDistrict(w, cells, d.id);
      if (created && n === 0) removeDistrict(w, d.id);
      else {
        this.activeDistrict = d.id;
        if (created) w.events.emit('notify', { text: `🗺️ Bezirk „${d.name}“ gegründet – Regeln im Menü „Bezirke“.`, kind: 'good' });
      }
    }
    this.onChange();
  }

  private up(e: PointerEvent): void {
    const w = this.world;
    const t = this.tool;
    const moved = Math.hypot(e.clientX - this.downPos.x, e.clientY - this.downPos.y);
    if (t.type === 'select') {
      if (moved < 5 && this.hover) this.onSelect(this.hover.x, this.hover.z, this.mouse.clone());
    } else if (t.type === 'line') {
      if (moved < 12) this.lineTap();
    } else if (t.type === 'service' || t.type === 'block') {
      if (moved < 12 && this.hover) {
        const p = this.pending;
        if (!this.touch || (p && p.x === this.hover.x && p.z === this.hover.z)) this.placeSingle();
        else {
          this.pending = { ...this.hover };
          this.onChange();
        }
      }
    } else if (t.type === 'mikrorayon') {
      if (this.start && this.hover) buildMikrorayon(w, planMikrorayon(w, this.start.x, this.start.z, this.hover.x, this.hover.z));
    } else if (this.start) {
      const cells = this.cells();
      if (t.type === 'road') placeRoads(w, cells, t.road);
      else if (t.type === 'oneway') {
        const r = setOneway(w, cells);
        if (r.message) w.events.emit('notify', { text: r.message, kind: 'info' });
      }
      else if (t.type === 'zone') setZone(w, cells, t.zone);
      else if (t.type === 'district') this.applyDistrict(t.action, cells);
      else if (t.type === 'bulldoze') bulldoze(w, cells);
    }
    this.start = null;
    this.refresh();
  }
}
