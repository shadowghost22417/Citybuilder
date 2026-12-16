import { RoadType, SIZE, Terrain, idx } from '../world/constants';
import type { Building, World } from '../world/World';
import { accessRoad } from '../zones/Growth';
import { planFactor } from './Doctrine';
import { findPath } from './Pathfinding';
import { jobSector } from './Traffic';

/** Goods per industrial worker and month (Kombinate are more productive). */
export const GOODS_PER_WORKER = 1;
/** Goods a commercial worker sells per month. */
export const GOODS_PER_SHOP_WORKER = 0.6;
/** Road load of one unit of goods (trucks are big and slow). */
export const TRUCK_LOAD = 0.12;
export const EXPORT_PRICE = 0.6;
export const IMPORT_PRICE = 0.9;
/** Path searches per month, to keep big cities smooth. */
const ROUTE_BUDGET = 260;

export interface FreightRoute {
  path: number[];
  amount: number;
}

export interface FreightStats {
  produced: number;
  delivered: number;
  exported: number;
  imported: number;
  /** Share of shops that received their goods. */
  supplied: number;
}

export function emptyFreightStats(): FreightStats {
  return { produced: 0, delivered: 0, exported: 0, imported: 0, supplied: 1 };
}

/**
 * Lays an outside connection: a highway from the west map edge with a short avenue on-ramp,
 * north of the river. Returns false when no dry strip was found.
 */
export function addOutsideConnection(world: World): boolean {
  if (world.outside.length > 0) return true;
  const LEN = 10;
  const order: number[] = [];
  for (let k = 0; k < 40; k++) order.push(Math.round(SIZE * 0.3) + (k % 2 ? -1 : 1) * Math.ceil(k / 2));
  for (const z of order) {
    if (z < 4 || z >= SIZE - 4) continue;
    let ok = true;
    for (let x = 0; x < LEN && ok; x++) {
      const i = idx(x, z);
      if (world.terrain[i] !== Terrain.Land || world.bld[i] >= 0 || (world.road[i] !== RoadType.None && world.road[i] !== RoadType.Highway)) ok = false;
    }
    if (!ok) continue;
    for (let x = 0; x < LEN; x++) {
      const i = idx(x, z);
      world.road[i] = x < LEN - 2 ? RoadType.Highway : RoadType.Avenue;
      world.tree[i] = 0;
    }
    world.outside = [idx(0, z)];
    return true;
  }
  return false;
}

function nearestOutside(world: World): number {
  for (const o of world.outside) if (world.road[o] !== RoadType.None) return o;
  return -1;
}

/**
 * Monthly goods flow: factories deliver to shops (nearest first), shops without a local supplier
 * import over the outside connection, surplus is exported there. Trucks load the roads.
 */
export function updateFreight(world: World): void {
  const stats = emptyFreightStats();
  const routes: FreightRoute[] = [];
  const truck = new Float32Array(SIZE * SIZE);
  const outside = nearestOutside(world);
  let budget = ROUTE_BUDGET;

  const factories: { b: Building; road: number; stock: number }[] = [];
  const shops: { b: Building; road: number; need: number }[] = [];
  for (const b of world.buildings.values()) {
    if (b.built < 1) continue;
    const sector = jobSector(b);
    if (sector === 'ind' && b.occupants > 0) {
      const stock = b.occupants * GOODS_PER_WORKER * (b.kind === 'kombinat' ? 2 : 1);
      stats.produced += stock;
      factories.push({ b, road: accessRoad(world, b), stock });
    } else if (b.kind === 'com') {
      b.goods = 0;
      if (b.occupants > 0) shops.push({ b, road: accessRoad(world, b), need: b.occupants * GOODS_PER_SHOP_WORKER });
      else b.goods = 1;
    }
  }

  const route = (from: number, to: number, amount: number): boolean => {
    if (from < 0 || to < 0) return false;
    let path: number[] | null = from === to ? [from] : null;
    if (!path) {
      if (budget <= 0) return false;
      budget--;
      path = findPath(world, from, to)?.path ?? null;
    }
    if (!path) return false;
    for (const c of path) truck[c] += amount * TRUCK_LOAD;
    routes.push({ path, amount });
    return true;
  };

  let suppliedShops = 0;
  for (const s of shops) {
    let need = s.need;
    // Nearest factories with stock first.
    const cands = factories
      .filter((f) => f.stock > 0 && f.road >= 0)
      .map((f) => ({ f, d: Math.abs(f.b.x - s.b.x) + Math.abs(f.b.z - s.b.z) }))
      .sort((a, b) => a.d - b.d)
      .slice(0, 3);
    for (const { f } of cands) {
      if (need <= 0) break;
      const amount = Math.min(need, f.stock);
      if (!route(f.road, s.road, amount)) continue;
      f.stock -= amount;
      need -= amount;
      stats.delivered += amount;
    }
    if (need > 0 && outside >= 0 && route(outside, s.road, need)) {
      stats.imported += need;
      need = 0;
    }
    s.b.goods = s.need > 0 ? 1 - need / s.need : 1;
    if (s.b.goods >= 0.5) suppliedShops++;
  }
  stats.supplied = shops.length > 0 ? suppliedShops / shops.length : 1;

  if (outside >= 0) {
    for (const f of factories) {
      if (f.stock <= 1) continue;
      if (route(f.road, outside, f.stock)) stats.exported += f.stock;
    }
  }

  world.freightTraffic = truck;
  world.freightRoutes = routes;
  world.freight = stats;
  // Planned economy: exports count towards the five-year plan.
  if (world.plan && planFactor(world) > 0) world.plan.production += Math.round(stats.exported * 0.5);
}

/** Monthly trade balance: export revenue minus import cost. */
export function tradeBalance(world: World): { exports: number; imports: number } {
  return { exports: world.freight.exported * EXPORT_PRICE, imports: world.freight.imported * IMPORT_PRICE };
}
