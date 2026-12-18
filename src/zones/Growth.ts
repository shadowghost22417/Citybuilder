import { LEVEL_THRESHOLDS, growCapacity, maxLevel } from '../buildings/Catalog';
import { marketFactorAt, planFactorAt, policyAt, styleAt } from '../sim/Doctrine';
import { growBuilding, removeBuilding } from '../world/Actions';
import { GrowKind, RoadType, SIZE, ZONE_INFO, Zone, idx, inBounds } from '../world/constants';
import type { Building, World } from '../world/World';

function cellReady(world: World, i: number, zone: Zone): boolean {
  return (
    world.zone[i] === zone &&
    world.bld[i] < 0 &&
    world.road[i] === RoadType.None &&
    world.roadDist[i] <= 3 &&
    world.power[i] === 1 &&
    world.water[i] === 1
  );
}

/** Quarter-turn rotation so the building's front (+z) faces its access road. */
export function facingRot(world: World, x: number, z: number, w: number, d: number): number {
  let best = -1;
  let bestDist = 99;
  for (let dz = 0; dz < d; dz++) {
    for (let dx = 0; dx < w; dx++) {
      const i = idx(x + dx, z + dz);
      if (world.roadDist[i] < bestDist) {
        bestDist = world.roadDist[i];
        best = world.roadAccess[i];
      }
    }
  }
  if (best < 0) return 0;
  const rx = (best % SIZE) + 0.5 - (x + w / 2);
  const rz = ((best / SIZE) | 0) + 0.5 - (z + d / 2);
  if (Math.abs(rx) > Math.abs(rz)) return rx > 0 ? 1 : 3;
  return rz > 0 ? 0 : 2;
}

function levelFor(world: World, x: number, z: number): number {
  const v = world.landValue[idx(x, z)];
  if (v >= LEVEL_THRESHOLDS[2]) return 2;
  return 1;
}

export function growthTick(world: World, rand: () => number): void {
  const candidates: Record<GrowKind, number[]> = { res: [], com: [], ind: [] };
  for (let i = 0; i < world.zone.length; i++) {
    const zone = world.zone[i] as Zone;
    if (zone === Zone.None) continue;
    if (cellReady(world, i, zone)) candidates[ZONE_INFO[zone as 1].kind].push(i);
  }
  let grewTrees = false;
  for (const kind of ['res', 'com', 'ind'] as GrowKind[]) {
    const demand = world.demand[kind];
    if (demand <= 0.05) continue;
    const list = candidates[kind];
    const attempts = Math.min(list.length, Math.ceil(demand * 2.5));
    for (let a = 0; a < attempts; a++) {
      const pick = Math.floor(rand() * list.length);
      const i = list[pick];
      const zone = world.zone[i] as Zone;
      if (!cellReady(world, i, zone)) continue;
      const x = i % SIZE;
      const z = (i / SIZE) | 0;
      const high = ZONE_INFO[zone as 1].high;
      let size = 1;
      if ((high || kind === 'ind') && rand() < 0.6) {
        let ok = true;
        for (let dz = 0; dz < 2 && ok; dz++) {
          for (let dx = 0; dx < 2 && ok; dx++) {
            ok = inBounds(x + dx, z + dz) && cellReady(world, idx(x + dx, z + dz), zone);
          }
        }
        if (ok) size = 2;
      }
      for (let dz = 0; dz < size; dz++) for (let dx = 0; dx < size; dx++) if (world.tree[idx(x + dx, z + dz)]) grewTrees = true;
      const rot = facingRot(world, x, z, size, size);
      growBuilding(world, kind, zone, x, z, size, levelFor(world, x, z), rot, Math.floor(rand() * 1000));
    }
  }
  if (grewTrees) world.events.emit('treesChanged');
}

/** Monthly: level up thriving buildings, abandon ones without services. */
export function monthlyBuildingUpdate(world: World, rand: () => number): void {
  const remove: number[] = [];
  for (const b of world.buildings.values()) {
    if (b.zone === Zone.None) continue;
    const hasRoad = world.roadDist[idx(b.x, b.z)] <= 3 || hasAnyAccess(world, b);
    if (!b.powered || !b.watered || !hasRoad) b.troubled++;
    else b.troubled = Math.max(0, b.troubled - 1);
    if (b.troubled > 8) {
      remove.push(b.id);
      continue;
    }
    const cell = idx(b.x, b.z);
    // Under the plan, private shops and offices stagnate (no level-ups for commerce).
    if (b.kind === 'com' && planFactorAt(world, cell) >= 0.5) continue;
    // Shops only grow with a steady supply of goods.
    if (b.kind === 'com' && (b.goods ?? 1) < 0.5) continue;
    // A burning building doesn't get an extra floor.
    if (b.fire) continue;
    const high = ZONE_INFO[b.zone as 1].high;
    if (b.level < levelCap(world, b, high) && b.built >= 1 && b.troubled === 0) {
      const v = avgLandValue(world, b);
      const full = b.capacity > 0 && b.occupants / b.capacity > (b.kind === 'res' ? 0.78 : 0.68);
      if (v >= LEVEL_THRESHOLDS[b.level] && full && b.happiness > 0.55 && rand() < 0.12) {
        b.level++;
        b.capacity = growCapacity(b.kind as GrowKind, high, b.level, b.w * b.d);
        // Rebuilding adopts the current architectural style of the city.
        const style = styleAt(world, cell);
        b.style = style === 'neutral' ? b.style : style;
        if (b.level === 4) world.events.emit('notify', { text: '🏙️ Ein Wolkenkratzer wächst in den Himmel!', kind: 'good' });
        b.built = 0.35;
        world.events.emit('buildingChanged', b.id);
      }
    }
  }
  for (const id of remove) {
    removeBuilding(world, id);
    world.events.emit('notify', { text: 'Ein Gebäude wurde verlassen (Strom, Wasser oder Straße fehlt).', kind: 'warn' });
  }
}

/** Highest level a building may reach: skyscrapers need a market doctrine, a district's highrise ban stops at 2. */
export function levelCap(world: World, b: Building, high: boolean): number {
  const cell = idx(b.x, b.z);
  const cap = maxLevel(high, b.w * b.d, marketFactorAt(world, cell));
  return policyAt(world, cell)?.highriseBan ? Math.min(cap, HIGHRISE_BAN_LEVEL) : cap;
}

/** Level cap in districts with a highrise ban. */
export const HIGHRISE_BAN_LEVEL = 2;

function hasAnyAccess(world: World, b: Building): boolean {
  for (let dz = 0; dz < b.d; dz++) for (let dx = 0; dx < b.w; dx++) if (world.roadDist[idx(b.x + dx, b.z + dz)] <= 3) return true;
  return false;
}

export function accessRoad(world: World, b: Building): number {
  let best = -1;
  let bestDist = 255;
  for (let dz = 0; dz < b.d; dz++) {
    for (let dx = 0; dx < b.w; dx++) {
      const i = idx(b.x + dx, b.z + dz);
      if (world.roadDist[i] < bestDist) {
        bestDist = world.roadDist[i];
        best = world.roadAccess[i];
      }
    }
  }
  return best;
}

function avgLandValue(world: World, b: Building): number {
  let s = 0;
  for (let dz = 0; dz < b.d; dz++) for (let dx = 0; dx < b.w; dx++) s += world.landValue[idx(b.x + dx, b.z + dz)];
  return s / (b.w * b.d);
}

export { avgLandValue };
