import { blockCost, blockSize, isPlaced, placeBlock, placeRoads, placeService } from '../world/Actions';
import { BLOCK_INFO, BlockId, ROAD_INFO, RoadType, SERVICE_INFO, ServiceKind, Terrain, idx, inBounds } from '../world/constants';
import type { World } from '../world/World';

export const MIKRORAYON_MIN = 12;
export const MIKRORAYON_MAX = 30;

export type LayoutItem =
  | { type: 'road'; x: number; z: number }
  | { type: 'block'; id: BlockId; x: number; z: number; rotated: boolean }
  | { type: 'service'; kind: ServiceKind; x: number; z: number };

export interface Layout {
  items: LayoutItem[];
  cost: number;
  residents: number;
  ok: boolean;
  reason?: string;
}

/**
 * Plans a micro-district ("Mikrorayon") in the rectangle: a ring road, rows of panel
 * blocks around a green courtyard, plus school, shop (Kaufhalle) and parks in the middle.
 */
export function planMikrorayon(world: World, ax: number, az: number, bx: number, bz: number): Layout {
  let x0 = Math.min(ax, bx);
  let z0 = Math.min(az, bz);
  let x1 = Math.max(ax, bx);
  let z1 = Math.max(az, bz);
  x1 = Math.min(x1, x0 + MIKRORAYON_MAX - 1);
  z1 = Math.min(z1, z0 + MIKRORAYON_MAX - 1);
  const W = x1 - x0 + 1;
  const D = z1 - z0 + 1;
  const items: LayoutItem[] = [];
  if (W < MIKRORAYON_MIN || D < MIKRORAYON_MIN) {
    return { items, cost: 0, residents: 0, ok: false, reason: `Mindestens ${MIKRORAYON_MIN}×${MIKRORAYON_MIN} Felder ziehen` };
  }
  const used = new Set<number>();
  const free = (x: number, z: number) => {
    if (!inBounds(x, z)) return false;
    const i = idx(x, z);
    if (used.has(i) || world.terrain[i] === Terrain.Water || world.road[i] !== RoadType.None) return false;
    const b = world.bld[i];
    return !(b >= 0 && isPlaced(world.buildings.get(b)!));
  };
  const freeRect = (x: number, z: number, w: number, d: number) => {
    for (let dz = 0; dz < d; dz++) for (let dx = 0; dx < w; dx++) if (!free(x + dx, z + dz)) return false;
    return true;
  };
  const mark = (x: number, z: number, w: number, d: number) => {
    for (let dz = 0; dz < d; dz++) for (let dx = 0; dx < w; dx++) used.add(idx(x + dx, z + dz));
  };

  // 1) Ring road (existing roads are reused).
  for (let x = x0; x <= x1; x++) {
    for (const z of [z0, z1]) addRoad(x, z);
  }
  for (let z = z0 + 1; z < z1; z++) {
    for (const x of [x0, x1]) addRoad(x, z);
  }
  function addRoad(x: number, z: number) {
    if (!inBounds(x, z)) return;
    const i = idx(x, z);
    if (world.terrain[i] === Terrain.Water || world.road[i] !== RoadType.None) return;
    const b = world.bld[i];
    if (b >= 0 && isPlaced(world.buildings.get(b)!)) return;
    items.push({ type: 'road', x, z });
    used.add(i);
  }

  // 2) Rows of blocks parallel to the ring: depth 1 (street front) and 3 (inner row, still within reach of the road).
  const lengths: BlockId[] = ['riegel', 'p9', 'p5'];
  const fillRow = (horizontal: boolean, fixed: number, from: number, to: number) => {
    let p = from;
    while (p <= to) {
      let placed = false;
      for (const id of lengths) {
        const len = BLOCK_INFO[id].w;
        if (p + len - 1 > to) continue;
        const [x, z] = horizontal ? [p, fixed] : [fixed, p];
        const { w, d } = blockSize(id, !horizontal);
        if (!freeRect(x, z, w, d)) continue;
        items.push({ type: 'block', id, x, z, rotated: !horizontal });
        mark(x, z, w, d);
        p += len + 1;
        placed = true;
        break;
      }
      if (!placed) p++;
    }
  };
  for (const depth of [1, 3]) {
    if (x0 + depth + 4 > x1 - depth - 4 || z0 + depth + 4 > z1 - depth - 4) break;
    // Long sides first, then the short sides between them.
    fillRow(true, z0 + depth, x0 + depth, x1 - depth);
    fillRow(true, z1 - depth, x0 + depth, x1 - depth);
    fillRow(false, x0 + depth, z0 + depth + 2, z1 - depth - 2);
    fillRow(false, x1 - depth, z0 + depth + 2, z1 - depth - 2);
  }
  // Point towers in the corners of the courtyard.
  for (const [cx, cz] of [[x0 + 2, z0 + 2], [x1 - 3, z0 + 2], [x0 + 2, z1 - 3], [x1 - 3, z1 - 3]]) {
    if (freeRect(cx, cz, 2, 2) && W >= 16 && D >= 16) {
      items.push({ type: 'block', id: 'p16', x: cx, z: cz, rotated: false });
      mark(cx, cz, 2, 2);
    }
  }

  // 3) Social infrastructure in the courtyard centre, parks around it.
  const mx = Math.floor((x0 + x1) / 2);
  const mz = Math.floor((z0 + z1) / 2);
  const centre: [ServiceKind, number, number][] = [['school', mx - 2, mz - 1], ['store', mx + 1, mz - 1]];
  for (const [kind, x, z] of centre) {
    const info = SERVICE_INFO[kind];
    if (freeRect(x, z, info.w, info.d)) {
      items.push({ type: 'service', kind, x, z });
      mark(x, z, info.w, info.d);
    }
  }
  let parks = 0;
  for (let z = z0 + 6; z <= z1 - 6; z++) {
    for (let x = x0 + 6; x <= x1 - 6; x++) {
      if (parks >= 12 || !free(x, z)) continue;
      if ((x + z) % 2 === 0) continue;
      items.push({ type: 'service', kind: 'park', x, z });
      used.add(idx(x, z));
      parks++;
    }
  }

  let cost = 0;
  let residents = 0;
  for (const it of items) {
    if (it.type === 'road') cost += ROAD_INFO[RoadType.Street].cost;
    else if (it.type === 'block') {
      cost += blockCost(world, it.id, idx(it.x, it.z));
      residents += BLOCK_INFO[it.id].capacity;
    } else cost += SERVICE_INFO[it.kind].cost;
  }
  return { items, cost, residents, ok: items.some((i) => i.type === 'block') };
}

/** Builds a planned Mikrorayon. All or nothing: the whole cost is checked first. */
export function buildMikrorayon(world: World, layout: Layout): boolean {
  if (!layout.ok) {
    if (layout.reason) world.events.emit('notify', { text: layout.reason, kind: 'warn' });
    return false;
  }
  if (layout.cost > world.money) {
    world.events.emit('notify', { text: `Nicht genug Geld (${layout.cost.toLocaleString('de-DE')} € nötig)`, kind: 'warn' });
    return false;
  }
  const roads = layout.items.filter((i) => i.type === 'road').map((i) => [i.x, i.z] as [number, number]);
  if (roads.length) placeRoads(world, roads, RoadType.Street);
  for (const it of layout.items) {
    if (it.type === 'block') placeBlock(world, it.id, it.x, it.z, it.rotated, true);
    else if (it.type === 'service') placeService(world, it.kind, it.x, it.z);
  }
  world.events.emit('notify', { text: `🏢 Mikrorayon gebaut: Wohnraum für ${layout.residents.toLocaleString('de-DE')} Menschen.`, kind: 'good' });
  return true;
}
