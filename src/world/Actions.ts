import { growCapacity, serviceCapacity } from '../buildings/Catalog';
import { recomputeRoadAccess } from '../roads/Roads';
import {
  BULLDOZE_COST,
  GrowKind,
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

const isService = (b: Building) => b.kind === 'power' || b.kind === 'water' || b.kind === 'park';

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

export function canPlaceRoad(world: World, i: number, type: RoadType): boolean {
  if (world.terrain[i] === Terrain.Water) return false;
  if (world.road[i] === type) return false;
  const b = world.bld[i] >= 0 ? world.buildings.get(world.bld[i]) : undefined;
  if (b && isService(b)) return false;
  return true;
}

export function placeRoads(world: World, cells: [number, number][], type: RoadType): ActionResult {
  const cost = roadCost(world, cells, type);
  if (cost === 0) return { ok: false, cost: 0 };
  if (!spend(world, cost)) return { ok: false, cost };
  for (const [x, z] of cells) {
    if (!inBounds(x, z)) continue;
    const i = idx(x, z);
    if (!canPlaceRoad(world, i, type)) continue;
    if (world.bld[i] >= 0) removeBuilding(world, world.bld[i]);
    world.road[i] = type;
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
    } else if (world.bld[i] < 0) world.tree[i] = 0;
  }
  for (const id of toRemove) removeBuilding(world, id);
  if (roads) afterRoadChange(world);
  else if (trees) world.events.emit('treesChanged');
  return { ok: true, cost };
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

export function canPlaceService(world: World, kind: ServiceKind, x: number, z: number): { ok: boolean; reason?: string } {
  const info = SERVICE_INFO[kind];
  let nearWater = false;
  for (let dz = 0; dz < info.d; dz++) {
    for (let dx = 0; dx < info.w; dx++) {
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
  for (let dz = 0; dz < info.d; dz++) {
    for (let dx = 0; dx < info.w; dx++) {
      const i = idx(x + dx, z + dz);
      if (world.bld[i] >= 0) removeBuilding(world, world.bld[i]);
      world.zone[i] = Zone.None;
      world.tree[i] = 0;
    }
  }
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

export function addBuilding(
  world: World,
  p: Pick<Building, 'kind' | 'x' | 'z' | 'w' | 'd' | 'rot' | 'zone' | 'level' | 'variant' | 'capacity' | 'built'>,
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
  return addBuilding(world, {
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
