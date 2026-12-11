import * as THREE from 'three';
import { roadLine } from '../roads/Roads';
import { blockCost, blockSize, bulldoze, canPlaceBlock, canPlaceRoad, canPlaceService, canZone, placeBlock, placeRoads, placeService, roadCost, setZone } from '../world/Actions';
import { BLOCK_INFO, BULLDOZE_COST, BlockId, ROAD_INFO, RoadType, SERVICE_INFO, ServiceKind, ZONE_INFO, Zone, idx, inBounds } from '../world/constants';
import { buildMikrorayon, planMikrorayon } from '../zones/Mikrorayon';
import type { World } from '../world/World';
import type { PreviewRenderer } from '../render/PreviewRenderer';
import type { CameraController } from '../render/CameraController';

export type ToolId =
  | { type: 'select' }
  | { type: 'road'; road: RoadType }
  | { type: 'zone'; zone: Zone }
  | { type: 'bulldoze' }
  | { type: 'service'; service: ServiceKind }
  | { type: 'block'; block: BlockId }
  | { type: 'mikrorayon' };

export const toolKey = (t: ToolId): string => {
  switch (t.type) {
    case 'road': return `road:${t.road}`;
    case 'zone': return `zone:${t.zone}`;
    case 'service': return `service:${t.service}`;
    case 'block': return `block:${t.block}`;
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
  onSelect: (x: number, z: number, ndc: THREE.Vector2) => void = () => {};
  onChange: () => void = () => {};

  constructor(
    private world: World,
    private dom: HTMLElement,
    private cam: CameraController,
    private preview: PreviewRenderer,
    public tooltip: HTMLElement,
  ) {
    dom.addEventListener('pointermove', (e) => this.move(e));
    dom.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      this.downPos = { x: e.clientX, y: e.clientY };
      const c = this.cellAt(e);
      const t = this.tool.type;
      if (c && t !== 'select' && t !== 'service' && t !== 'block') this.start = c;
    });
    window.addEventListener('pointerup', (e) => {
      if (e.button !== 0) return;
      if (e.target !== dom && !this.start) return;
      this.up(e);
    });
    window.addEventListener('keydown', (e) => {
      if (e.key.toLowerCase() === 'r' && (e.target as HTMLElement)?.tagName !== 'INPUT') {
        this.rotated = !this.rotated;
        this.refresh();
      }
    });
    dom.addEventListener('pointerleave', () => {
      this.hover = null;
      if (!this.start) this.refresh();
    });
  }

  setTool(t: ToolId): void {
    this.tool = t;
    this.start = null;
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
    this.tooltip.style.left = `${e.clientX + 16}px`;
    this.tooltip.style.top = `${e.clientY + 16}px`;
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
      case 'road': return roadLine(s.x, s.z, h.x, h.z);
      case 'zone':
      case 'mikrorayon':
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
    } else if (t.type === 'zone') {
      const color = t.zone === Zone.None ? 0xffffff : ZONE_INFO[t.zone as 1].color;
      const cells = this.cells();
      for (const [x, z] of cells) out.push({ x, z, ok: canZone(w, idx(x, z)), color });
      if (cells.length) text = t.zone === Zone.None ? 'Zone entfernen' : `${ZONE_INFO[t.zone as 1].name} – nur bis 3 Felder neben Straßen`;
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
      text = `${info.name} (${info.floors} Etagen, ${info.capacity} Bewohner): ${blockCost(w, t.block).toLocaleString('de-DE')} € · R = drehen${check.ok ? '' : ' – ' + check.reason}`;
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
    this.preview.show(out);
    this.tooltip.textContent = text;
    this.tooltip.style.display = text ? 'block' : 'none';
  }

  private up(e: PointerEvent): void {
    const w = this.world;
    const t = this.tool;
    const moved = Math.hypot(e.clientX - this.downPos.x, e.clientY - this.downPos.y);
    if (t.type === 'select') {
      if (moved < 5 && this.hover) this.onSelect(this.hover.x, this.hover.z, this.mouse.clone());
    } else if (t.type === 'service') {
      if (moved < 5 && this.hover) {
        const o = this.serviceOrigin(t.service, this.hover);
        placeService(w, t.service, o.x, o.z);
      }
    } else if (t.type === 'block') {
      if (moved < 5 && this.hover) {
        const o = this.blockOrigin(t.block, this.hover);
        placeBlock(w, t.block, o.x, o.z, this.rotated);
      }
    } else if (t.type === 'mikrorayon') {
      if (this.start && this.hover) buildMikrorayon(w, planMikrorayon(w, this.start.x, this.start.z, this.hover.x, this.hover.z));
    } else if (this.start) {
      const cells = this.cells();
      if (t.type === 'road') placeRoads(w, cells, t.road);
      else if (t.type === 'zone') setZone(w, cells, t.zone);
      else if (t.type === 'bulldoze') bulldoze(w, cells);
    }
    this.start = null;
    this.refresh();
  }
}
