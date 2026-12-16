import { accessRoad } from '../zones/Growth';
import { ROAD_INFO, RoadType, SERVICE_INFO, ServiceKind } from '../world/constants';
import { planFactor } from './Doctrine';
import type { Building, World } from '../world/World';
import { findPath } from './Pathfinding';

/** Share of residents who commute by car. Planned cities have few private cars. */
export function carShare(world: World): number {
  return 0.8 - 0.5 * planFactor(world);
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
    home.workplace = best.id;
    home.commute = res.path;
    home.commuteCost = res.cost;
  }
}

/** Monthly: sums commuter trips onto roads; lets some commuters re-route. */
export function updateTrafficFlow(world: World, rand: () => number): void {
  const flow = new Float32Array(world.traffic.length);
  const share = carShare(world);
  for (const b of world.buildings.values()) {
    if (b.kind !== 'res' || !b.commute) continue;
    const trips = b.occupants * 0.55 * share;
    for (const c of b.commute) flow[c] += trips;
  }
  // Smooth so routes don't oscillate wildly.
  let sum = 0;
  let count = 0;
  for (let i = 0; i < flow.length; i++) {
    world.traffic[i] = world.traffic[i] * 0.4 + flow[i] * 0.6;
    const t = world.road[i] as RoadType;
    if (t !== RoadType.None && world.traffic[i] > 1) {
      sum += Math.min(2, world.traffic[i] / ROAD_INFO[t].capacity);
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
  return world.traffic[i] / ROAD_INFO[t].capacity;
}
