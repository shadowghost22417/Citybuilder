import { growCapacity, serviceCapacity } from '../buildings/Catalog';
import { recomputeRoadAccess } from '../roads/Roads';
import { marketFactorAt, meetsDoctrineAt, planFactorAt, policyAt, styleAt } from '../sim/Doctrine';
import { facingRot } from '../zones/Growth';
import { revalidateLines } from '../sim/Transit';
import {
  BLOCK_INFO,
  BlockId,
  BULLDOZE_COST,
  GrowKind,
  HIGHWAY_UNLOCK_POP,
  ONEWAY_COST,
  ROAD_INFO,
  RoadType,
  SERVICE_INFO,
  ServiceKind,
  Terrain,
  ZONE_INFO,
  Zone,
  idx,
  inBounds,
} from './constants';
import type { Building, World } from './World';

export interface ActionResult {
  ok: boolean;
  cost: number;
  message?: string;
}

/** Placed (not zoned) buildings: services, landmarks and panel blocks. */
export const isPlaced = (b: Building) => b.zone === Zone.None;
const isService = isPlaced;

export function spend(world: World, cost: number): boolean {
  if (cost > world.money) {
    world.events.emit('notify', { text: 'Nicht genug Geld!', kind: 'warn' });
    return false;
  }
  world.money -= cost;
  return true;
}

export function roadCost(world: World, cells: [number, number][], type: RoadType): number {
  let cost = 0;
  for (const [x, z] of cells) {
    if (!inBounds(x, z)) continue;
    const i = idx(x, z);
    if (!canPlaceRoad(world, i, type)) continue;
    cost += ROAD_INFO[type as 1 | 2].cost;
  }
  return cost;
}

export function highwayUnlocked(world: World): boolean {
  return world.sandbox || world.stats.population >= HIGHWAY_UNLOCK_POP;
}

export function canPlaceRoad(world: World, i: number, type: RoadType): boolean {
  if (world.terrain[i] === Terrain.Water) return false;
  if (world.road[i] === type) return false;
  const b = world.bld[i] >= 0 ? world.buildings.get(world.bld[i]) : undefined;
  if (b && isService(b)) return false;
  return true;
}

export function placeRoads(world: World, cells: [number, number][], type: RoadType): ActionResult {
  if (type === RoadType.Highway && !highwayUnlocked(world)) {
    world.events.emit('notify', { text: `Autobahn ab ${HIGHWAY_UNLOCK_POP.toLocaleString('de-DE')} Einwohnern`, kind: 'warn' });
    return { ok: false, cost: 0 };
  }
  const cost = roadCost(world, cells, type);
  if (cost === 0) return { ok: false, cost: 0 };
  if (!spend(world, cost)) return { ok: false, cost };
  for (const [x, z] of cells) {
    if (!inBounds(x, z)) continue;
    const i = idx(x, z);
    if (!canPlaceRoad(world, i, type)) continue;
    if (world.bld[i] >= 0) removeBuilding(world, world.bld[i]);
    world.road[i] = type;
    world.oneway[i] = 0;
    world.zone[i] = Zone.None;
    world.tree[i] = 0;
  }
  afterRoadChange(world);
  return { ok: true, cost };
}

export function afterRoadChange(world: World): void {
  recomputeRoadAccess(world);
  // Zones too far from any road are cleared.
  for (let i = 0; i < world.zone.length; i++) {
    if (world.zone[i] !== Zone.None && world.roadDist[i] === 255 && world.bld[i] < 0) world.zone[i] = Zone.None;
  }
  for (const b of world.buildings.values()) b.commute = null;
  world.events.emit('roadsChanged');
  world.events.emit('zonesChanged');
  if (world.lines.length) revalidateLines(world);
  world.events.emit('treesChanged');
}

export function bulldoze(world: World, cells: [number, number][]): ActionResult {
  let cost = 0;
  let roads = false;
  const toRemove = new Set<number>();
  let trees = false;
  for (const [x, z] of cells) {
    if (!inBounds(x, z)) continue;
    const i = idx(x, z);
    if (world.road[i] !== RoadType.None) {
      cost += BULLDOZE_COST;
      roads = true;
    } else if (world.bld[i] >= 0) {
      toRemove.add(world.bld[i]);
    } else if (world.tree[i]) {
      cost += 1;
      trees = true;
    }
  }
  cost += toRemove.size * BULLDOZE_COST * 4;
  if (cost === 0) return { ok: false, cost: 0 };
  if (!spend(world, cost)) return { ok: false, cost };
  for (const [x, z] of cells) {
    if (!inBounds(x, z)) continue;
    const i = idx(x, z);
    if (world.road[i] !== RoadType.None) {
      world.money += ROAD_INFO[world.road[i] as 1 | 2].cost * 0.5;
      world.road[i] = RoadType.None;
      world.oneway[i] = 0;
    } else if (world.bld[i] < 0) world.tree[i] = 0;
  }
  for (const id of toRemove) removeBuilding(world, id);
  if (roads) afterRoadChange(world);
  else if (trees) world.events.emit('treesChanged');
  return { ok: true, cost };
}

/**
 * One-way tool: the drag direction becomes the driving direction of every street cell on the path.
 * Dragging the same way again turns the cells back into two-way streets. Highways stay two-way.
 */
export function setOneway(world: World, cells: [number, number][]): ActionResult {
  const dirs: { i: number; d: number }[] = [];
  for (let k = 0; k < cells.length; k++) {
    const [x, z] = cells[k];
    if (!inBounds(x, z)) continue;
    const i = idx(x, z);
    const t = world.road[i] as RoadType;
    if (t === RoadType.None || t === RoadType.Highway) continue;
    const [ax, az] = k + 1 < cells.length ? cells[k] : cells[k - 1] ?? cells[k];
    const [bx, bz] = k + 1 < cells.length ? cells[k + 1] : cells[k];
    const dx = bx - ax;
    const dz = bz - az;
    const d = dz < 0 ? 0 : dx > 0 ? 1 : dz > 0 ? 2 : dx < 0 ? 3 : -1;
    if (d >= 0) dirs.push({ i, d: d + 1 });
  }
  if (dirs.length === 0) return { ok: false, cost: 0, message: 'Über Straßen ziehen' };
  const clear = dirs.every(({ i, d }) => world.oneway[i] === d);
  const cost = clear ? 0 : dirs.length * ONEWAY_COST;
  if (!spend(world, cost)) return { ok: false, cost };
  for (const { i, d } of dirs) world.oneway[i] = clear ? 0 : d;
  for (const b of world.buildings.values()) b.commute = null;
  world.events.emit('roadsChanged');
  if (world.lines.length) revalidateLines(world);
  return { ok: true, cost, message: clear ? 'Wieder in beide Richtungen befahrbar' : undefined };
}

export function canZone(world: World, i: number): boolean {
  return world.terrain[i] === Terrain.Land && world.road[i] === RoadType.None && world.roadDist[i] !== 255;
}

export function setZone(world: World, cells: [number, number][], zone: Zone): ActionResult {
  let changed = false;
  for (const [x, z] of cells) {
    if (!inBounds(x, z)) continue;
    const i = idx(x, z);
    if (!canZone(world, i)) continue;
    const bid = world.bld[i];
    if (bid >= 0) {
      const b = world.buildings.get(bid)!;
      if (isService(b)) continue;
      if (b.zone !== zone) removeBuilding(world, bid);
    }
    if (world.zone[i] !== zone) {
      world.zone[i] = zone;
      changed = true;
    }
  }
  if (changed) world.events.emit('zonesChanged');
  return { ok: changed, cost: 0 };
}

/** Checks that a w×d footprint is free land (zoned buildings may be replaced). */
export function checkFootprint(world: World, x: number, z: number, w: number, d: number): { ok: boolean; reason?: string } {
  for (let dz = 0; dz < d; dz++) {
    for (let dx = 0; dx < w; dx++) {
      const cx = x + dx;
      const cz = z + dz;
      if (!inBounds(cx, cz)) return { ok: false, reason: 'Außerhalb der Karte' };
      const i = idx(cx, cz);
      if (world.terrain[i] === Terrain.Water) return { ok: false, reason: 'Nicht auf Wasser' };
      if (world.road[i] !== RoadType.None) return { ok: false, reason: 'Straße im Weg' };
      const bid = world.bld[i];
      if (bid >= 0 && isService(world.buildings.get(bid)!)) return { ok: false, reason: 'Gebäude im Weg' };
    }
  }
  return { ok: true };
}

export function canPlaceService(world: World, kind: ServiceKind, x: number, z: number): { ok: boolean; reason?: string } {
  const info = SERVICE_INFO[kind];
  if (!meetsDoctrineAt(world, info.doctrine, idx(x, z))) return { ok: false, reason: info.doctrine === 'plan' ? 'Nur mit Doktrin „Plan“ (Stadt oder Bezirk)' : 'Nur mit Doktrin „Markt“ (Stadt oder Bezirk)' };
  let nearWater = false;
  const fp = checkFootprint(world, x, z, info.w, info.d);
  if (!fp.ok) return fp;
  if (kind === 'water') {
    for (let dz = -1; dz <= info.d; dz++) {
      for (let dx = -1; dx <= info.w; dx++) {
        const cx = x + dx;
        const cz = z + dz;
        if (inBounds(cx, cz) && world.terrain[idx(cx, cz)] === Terrain.Water) nearWater = true;
      }
    }
    if (!nearWater) return { ok: false, reason: 'Muss am Wasser stehen' };
  }
  return { ok: true };
}

export function placeService(world: World, kind: ServiceKind, x: number, z: number): ActionResult {
  const check = canPlaceService(world, kind, x, z);
  if (!check.ok) {
    world.events.emit('notify', { text: check.reason!, kind: 'warn' });
    return { ok: false, cost: 0, message: check.reason };
  }
  const info = SERVICE_INFO[kind];
  if (!spend(world, info.cost)) return { ok: false, cost: info.cost };
  clearFootprint(world, x, z, info.w, info.d);
  addBuilding(world, {
    kind,
    x,
    z,
    w: info.w,
    d: info.d,
    rot: 0,
    zone: Zone.None,
    level: 1,
    variant: 0,
    capacity: serviceCapacity(kind),
    built: 0,
  });
  world.events.emit('zonesChanged');
  world.events.emit('treesChanged');
  return { ok: true, cost: info.cost };
}

function clearFootprint(world: World, x: number, z: number, w: number, d: number): void {
  for (let dz = 0; dz < d; dz++) {
    for (let dx = 0; dx < w; dx++) {
      const i = idx(x + dx, z + dz);
      if (world.bld[i] >= 0) removeBuilding(world, world.bld[i]);
      world.zone[i] = Zone.None;
      world.tree[i] = 0;
    }
  }
}

/** Footprint of a panel block; long blocks can be rotated to run along z. */
export function blockSize(id: BlockId, rotated: boolean): { w: number; d: number } {
  const b = BLOCK_INFO[id];
  return rotated ? { w: b.d, d: b.w } : { w: b.w, d: b.d };
}

/** Panel blocks are cheaper in a planned economy and pricier on the market (city or district doctrine at `cell`). */
export function blockCost(world: World, id: BlockId, cell = -1): number {
  const pf = cell >= 0 ? planFactorAt(world, cell) : Math.max(0, -world.doctrine / 100);
  const mf = cell >= 0 ? marketFactorAt(world, cell) : Math.max(0, world.doctrine / 100);
  return Math.round(BLOCK_INFO[id].cost * (1 - 0.4 * pf + 0.4 * mf));
}

/** Panel blocks above this many floors are not allowed in a district with a highrise ban. */
export const HIGHRISE_BAN_FLOORS = 5;

export function canPlaceBlock(world: World, id: BlockId, x: number, z: number, rotated: boolean): { ok: boolean; reason?: string } {
  const info = BLOCK_INFO[id];
  if (inBounds(x, z) && !meetsDoctrineAt(world, info.doctrine, idx(x, z))) return { ok: false, reason: 'Nur mit Doktrin „Plan“ (Stadt oder Bezirk)' };
  const { w, d } = blockSize(id, rotated);
  const fp = checkFootprint(world, x, z, w, d);
  if (!fp.ok) return fp;
  if (info.floors > HIGHRISE_BAN_FLOORS) {
    for (let dz = 0; dz < d; dz++) for (let dx = 0; dx < w; dx++) {
      if (policyAt(world, idx(x + dx, z + dz))?.highriseBan) return { ok: false, reason: 'Hochhausverbot in diesem Bezirk' };
    }
  }
  let access = false;
  for (let dz = 0; dz < d && !access; dz++) for (let dx = 0; dx < w && !access; dx++) access = world.roadDist[idx(x + dx, z + dz)] <= 3;
  if (!access) return { ok: false, reason: 'Braucht eine Straße in der Nähe' };
  return { ok: true };
}

/** Orientation for long blocks: face the nearest road but stay aligned with the long axis. */
function blockRot(world: World, x: number, z: number, w: number, d: number): number {
  const r = facingRot(world, x, z, w, d);
  if (w === d) return r;
  if (w > d) return r === 1 || r === 3 ? 0 : r;
  return r === 0 || r === 2 ? 1 : r;
}

export function placeBlock(world: World, id: BlockId, x: number, z: number, rotated: boolean, quiet = false): ActionResult {
  const check = canPlaceBlock(world, id, x, z, rotated);
  if (!check.ok) {
    if (!quiet) world.events.emit('notify', { text: check.reason!, kind: 'warn' });
    return { ok: false, cost: 0, message: check.reason };
  }
  const cost = blockCost(world, id, idx(x, z));
  if (!spend(world, cost)) return { ok: false, cost };
  const { w, d } = blockSize(id, rotated);
  clearFootprint(world, x, z, w, d);
  const b = addBuilding(world, {
    kind: 'res',
    x,
    z,
    w,
    d,
    rot: blockRot(world, x, z, w, d),
    zone: Zone.None,
    level: 1,
    variant: Math.floor(Math.random() * 1000),
    capacity: BLOCK_INFO[id].capacity,
    built: 0,
  });
  b.blueprint = id;
  b.style = 'plan';
  world.events.emit('buildingChanged', b.id);
  world.events.emit('zonesChanged');
  world.events.emit('treesChanged');
  return { ok: true, cost };
}

export function addBuilding(
  world: World,
  p: Pick<Building, 'kind' | 'x' | 'z' | 'w' | 'd' | 'rot' | 'zone' | 'level' | 'variant' | 'capacity' | 'built'> & Partial<Pick<Building, 'style'>>,
): Building {
  const b: Building = {
    ...p,
    id: world.nextId++,
    occupants: 0,
    powered: false,
    watered: false,
    happiness: 0.6,
    troubled: 0,
    workplace: -1,
    commute: null,
    commuteCost: 0,
  };
  world.buildings.set(b.id, b);
  for (let dz = 0; dz < b.d; dz++) for (let dx = 0; dx < b.w; dx++) world.bld[idx(b.x + dx, b.z + dz)] = b.id;
  world.events.emit('buildingAdded', b.id);
  return b;
}

export function removeBuilding(world: World, id: number): void {
  const b = world.buildings.get(id);
  if (!b) return;
  for (let dz = 0; dz < b.d; dz++) {
    for (let dx = 0; dx < b.w; dx++) {
      const i = idx(b.x + dx, b.z + dz);
      if (world.bld[i] === id) world.bld[i] = -1;
    }
  }
  world.buildings.delete(id);
  world.events.emit('buildingRemoved', id);
}

export function growBuilding(world: World, kind: GrowKind, zone: Zone, x: number, z: number, size: number, level: number, rot: number, variant: number): Building {
  const high = ZONE_INFO[zone as 1].high;
  for (let dz = 0; dz < size; dz++) for (let dx = 0; dx < size; dx++) world.tree[idx(x + dx, z + dz)] = 0;
  // Districts with a highrise ban keep high-density zones low (no panel towers or glass offices).
  const style = high && policyAt(world, idx(x, z))?.highriseBan ? 'neutral' : styleAt(world, idx(x, z));
  return addBuilding(world, {
    style,
    kind,
    x,
    z,
    w: size,
    d: size,
    rot,
    zone,
    level,
    variant,
    capacity: growCapacity(kind, high, level, size * size),
    built: 0,
  });
}
