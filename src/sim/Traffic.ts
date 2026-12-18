import { accessRoad } from '../zones/Growth';
import { RoadType, SERVICE_INFO, ServiceKind, idx } from '../world/constants';
import { planFactor, planFactorAt, policyAt } from './Doctrine';
import type { Building, World } from '../world/World';
import { findPath } from './Pathfinding';
import { roadCapacity } from '../roads/Roads';
import { bestTransitTrip, updateRidership } from './Transit';

/** Walking/cycling is slow: cost factor on the car route length for people without car or transit. */
const WALK_FACTOR = 1.9;

/** District rule "Autoarm" halves the car share. */
export const CAR_LIMIT_FACTOR = 0.5;

/** Share of residents who commute by car. Planned cities (or districts, at `cell`) have few private cars. */
export function carShare(world: World, cell = -1): number {
  if (cell < 0) return 0.8 - 0.5 * planFactor(world);
  const s = 0.8 - 0.5 * planFactorAt(world, cell);
  return policyAt(world, cell)?.carLimit ? s * CAR_LIMIT_FACTOR : s;
}

/** Job sector of a building, if it offers work places. */
export function jobSector(b: Building): 'com' | 'ind' | null {
  if (b.kind === 'com' || b.kind === 'ind') return b.kind;
  if (b.kind === 'res') return null;
  return SERVICE_INFO[b.kind as ServiceKind].sector ?? null;
}

let cursor = 0;

/** Assigns workplaces + routes for up to `budget` residential buildings. */
export function assignCommutes(world: World, rand: () => number, budget: number): void {
  const homes: Building[] = [];
  const jobs: Building[] = [];
  for (const b of world.buildings.values()) {
    if (b.kind === 'res') homes.push(b);
    else if (jobSector(b) && b.built >= 1) jobs.push(b);
  }
  if (homes.length === 0) return;
  let done = 0;
  for (let n = 0; n < homes.length && done < budget; n++) {
    cursor = (cursor + 1) % homes.length;
    const home = homes[cursor];
    if (home.occupants <= 0) continue;
    if (home.commute && world.buildings.has(home.workplace)) continue;
    done++;
    home.commute = null;
    home.workplace = -1;
    if (jobs.length === 0) continue;
    const start = accessRoad(world, home);
    if (start < 0) continue;
    // Sample a few workplaces, prefer close ones.
    let best: Building | null = null;
    let bestScore = Infinity;
    for (let s = 0; s < 8; s++) {
      const j = jobs[Math.floor(rand() * jobs.length)];
      const dist = Math.abs(j.x - home.x) + Math.abs(j.z - home.z);
      const score = dist * (0.6 + rand() * 0.8);
      if (score < bestScore) {
        bestScore = score;
        best = j;
      }
    }
    if (!best) continue;
    const goal = accessRoad(world, best);
    if (goal < 0) continue;
    const res = start === goal ? { path: [start], cost: 1 } : findPath(world, start, goal);
    if (!res) continue;
    // One-way streets: the way home can differ.
    let back: number[] | null = null;
    let backCost = res.cost;
    if (res.path.some((c) => world.oneway[c])) {
      const r2 = findPath(world, goal, start);
      if (!r2) continue;
      back = r2.path;
      backCost = r2.cost;
    }
    home.workplace = best.id;
    home.commute = res.path;
    home.commuteBack = back;
    const carCost = (res.cost + backCost) / 2;
    // Mode choice: car owners take whatever is faster; everybody else rides if a line serves them, else walks.
    const share = carShare(world, idx(home.x, home.z));
    const trip = bestTransitTrip(world, home, best);
    const walkCost = res.path.length * WALK_FACTOR;
    let carUsers = share;
    let transit = 0;
    if (trip) {
      transit = 1 - share;
      if (trip.cost < carCost) {
        transit = 1;
        carUsers = 0;
      }
    }
    const walkers = Math.max(0, 1 - carUsers - transit);
    home.transitShare = transit;
    home.transitLines = trip ? trip.lines : [];
    home.carShare = carUsers;
    home.commuteCost = carUsers * carCost + transit * (trip?.cost ?? 0) + walkers * walkCost;
  }
}

/** Monthly: sums commuter trips onto roads; lets some commuters re-route. */
export function updateTrafficFlow(world: World, rand: () => number): void {
  const flow = new Float32Array(world.traffic.length);
  const share = carShare(world);
  for (const b of world.buildings.values()) {
    if (b.kind !== 'res' || !b.commute) continue;
    const trips = b.occupants * 0.55 * (b.carShare ?? share);
    if (b.commuteBack) {
      for (const c of b.commute) flow[c] += trips * 0.5;
      for (const c of b.commuteBack) flow[c] += trips * 0.5;
    } else for (const c of b.commute) flow[c] += trips;
  }
  for (let i = 0; i < flow.length; i++) flow[i] += world.freightTraffic[i];
  updateRidership(world, flow);
  // Smooth so routes don't oscillate wildly.
  let sum = 0;
  let count = 0;
  for (let i = 0; i < flow.length; i++) {
    world.traffic[i] = world.traffic[i] * 0.4 + flow[i] * 0.6;
    const t = world.road[i] as RoadType;
    if (t !== RoadType.None && world.traffic[i] > 1) {
      sum += Math.min(2, world.traffic[i] / roadCapacity(world, i));
      count++;
    }
  }
  world.stats.congestion = count > 0 ? sum / count : 0;
  for (const b of world.buildings.values()) {
    if (b.kind === 'res' && b.commute && rand() < 0.2) b.commute = null;
  }
}

/** Congestion (flow / capacity) on a road cell. */
export function congestion(world: World, i: number): number {
  const t = world.road[i] as RoadType;
  if (t === RoadType.None) return 0;
  return world.traffic[i] / roadCapacity(world, i);
}
