import { roadLine } from '../roads/Roads';
import { RoadType, SIZE, idx } from '../world/constants';
import type { Building, World } from '../world/World';
import { marketFactor, planFactor } from './Doctrine';
import { findPath } from './Pathfinding';

export type TransitMode = 'bus' | 'tram' | 'metro';

export interface TransitInfo {
  name: string;
  icon: string;
  /** New stop / station. */
  stopCost: number;
  /** Tram tracks or metro tunnel per cell. */
  cellCost: number;
  /** Purchase price of one vehicle. */
  vehicleCost: number;
  /** Monthly upkeep per vehicle. */
  upkeep: number;
  /** Commuter trips one vehicle carries per month. */
  capacity: number;
  /** Cells per time unit relative to a car on a street. */
  speed: number;
  /** How much road congestion slows it down (bus 1, tram 0.5, metro 0). */
  jam: number;
  minPop: number;
  colors: number[];
}

export const TRANSIT_INFO: Record<TransitMode, TransitInfo> = {
  bus: { name: 'Bus', icon: '🚌', stopCost: 250, cellCost: 0, vehicleCost: 400, upkeep: 55, capacity: 130, speed: 1, jam: 1, minPop: 0, colors: [0xf2b134, 0xe07b39, 0xc9a227, 0xd98e04] },
  tram: { name: 'Straßenbahn', icon: '🚋', stopCost: 500, cellCost: 45, vehicleCost: 1500, upkeep: 130, capacity: 380, speed: 1.4, jam: 0.5, minPop: 800, colors: [0xd64545, 0xb83280, 0xe8505b, 0x9b2c2c] },
  metro: { name: 'Metro', icon: '🚇', stopCost: 4500, cellCost: 260, vehicleCost: 6000, upkeep: 420, capacity: 1300, speed: 3, jam: 0, minPop: 4000, colors: [0x3b7dd8, 0x2f9e6e, 0x7b5cd6, 0x1aa3b8] },
};

/** Walking distance (cells) people accept to a stop. */
export const WALK_RADIUS = 5;
const WALK_COST = 1.4;
const TRANSFER_COST = 5;

export interface TransitLine {
  id: number;
  mode: TransitMode;
  /** Stop cells in order; the line runs as a loop back to the first stop. */
  stops: number[];
  /** Cells the vehicles drive through (closed loop, starts at stops[0]). */
  path: number[];
  /** Index into `path` of each stop. */
  stopAt: number[];
  vehicles: number;
  color: number;
  /** Commuter trips per month last month. */
  riders: number;
}

export function lineName(l: TransitLine): string {
  return `${TRANSIT_INFO[l.mode].name} ${l.id}`;
}

/** Plan cities build public transport cheaply. */
export function transitPriceFactor(world: World): number {
  return 1 - 0.3 * planFactor(world);
}

export function lineCapacity(l: TransitLine): number {
  return l.vehicles * TRANSIT_INFO[l.mode].capacity;
}

/** Whether a stop of this mode may sit on cell i. */
export function canPlaceStop(world: World, mode: TransitMode, i: number): boolean {
  const r = world.road[i] as RoadType;
  if (r === RoadType.None) return false;
  // Buses and trams can't stop on a highway.
  return r !== RoadType.Highway || mode === 'metro';
}

export function hasStop(world: World, mode: TransitMode, i: number): boolean {
  return world.lines.some((l) => l.mode === mode && l.stops.includes(i));
}

/** Route through all stops and back to the first; null if a leg is impossible. */
export function routeLine(world: World, mode: TransitMode, stops: number[]): { path: number[]; stopAt: number[] } | null {
  if (stops.length < 2) return null;
  const path: number[] = [stops[0]];
  const stopAt: number[] = [0];
  for (let k = 0; k < stops.length; k++) {
    const a = stops[k];
    const b = stops[(k + 1) % stops.length];
    let leg: number[] | null;
    if (mode === 'metro') {
      // Tunnels run straight underground, independent of streets and water.
      const ax = a % SIZE, az = (a / SIZE) | 0, bx = b % SIZE, bz = (b / SIZE) | 0;
      leg = roadLine(ax, az, bx, bz).map(([x, z]) => idx(x, z));
    } else {
      leg = a === b ? [a] : findPath(world, a, b)?.path ?? null;
    }
    if (!leg) return null;
    for (let j = 1; j < leg.length; j++) path.push(leg[j]);
    if (k + 1 < stops.length) stopAt.push(path.length - 1);
  }
  path.pop(); // the loop ends where it started
  return { path, stopAt };
}

/** Building cost of a (new) line: new stops, missing tracks/tunnel, vehicles. */
export function lineCost(world: World, mode: TransitMode, stops: number[], path: number[], vehicles: number): number {
  const info = TRANSIT_INFO[mode];
  let cost = vehicles * info.vehicleCost;
  for (const s of new Set(stops)) if (!hasStop(world, mode, s)) cost += info.stopCost;
  if (mode === 'tram') for (const c of new Set(path)) if (!world.tramTrack[c]) cost += info.cellCost;
  if (mode === 'metro') for (const c of new Set(path)) if (!world.metroTunnel[c]) cost += info.cellCost;
  return Math.round(cost * transitPriceFactor(world));
}

export function defaultVehicles(mode: TransitMode, pathLength: number): number {
  return Math.max(2, Math.min(mode === 'metro' ? 6 : 8, Math.round(pathLength / (mode === 'metro' ? 40 : 18))));
}

export function createLine(world: World, mode: TransitMode, stops: number[]): { ok: boolean; message?: string; line?: TransitLine } {
  const info = TRANSIT_INFO[mode];
  if (!world.sandbox && world.stats.population < info.minPop) return { ok: false, message: `${info.name} ab ${info.minPop.toLocaleString('de-DE')} Einwohnern` };
  const uniq = stops.filter((s, k) => k === 0 || s !== stops[k - 1]);
  if (uniq.length < 2) return { ok: false, message: 'Mindestens 2 Haltestellen nötig' };
  for (const s of uniq) if (!canPlaceStop(world, mode, s)) return { ok: false, message: 'Haltestellen nur auf Straßen' };
  const r = routeLine(world, mode, uniq);
  if (!r) return { ok: false, message: 'Keine Verbindung zwischen den Haltestellen (Straßen/Einbahnstraßen prüfen)' };
  const vehicles = defaultVehicles(mode, r.path.length);
  const cost = lineCost(world, mode, uniq, r.path, vehicles);
  if (cost > world.money) return { ok: false, message: `Nicht genug Geld (${cost.toLocaleString('de-DE')} €)` };
  world.money -= cost;
  const used = new Set(world.lines.filter((l) => l.mode === mode).map((l) => l.color));
  const color = info.colors.find((c) => !used.has(c)) ?? info.colors[world.nextLineId % info.colors.length];
  const line: TransitLine = { id: world.nextLineId++, mode, stops: uniq, path: r.path, stopAt: r.stopAt, vehicles, color, riders: 0 };
  layInfrastructure(world, line);
  world.lines.push(line);
  invalidateCommutes(world);
  world.events.emit('transitChanged');
  return { ok: true, line };
}

function layInfrastructure(world: World, l: TransitLine): void {
  if (l.mode === 'tram') for (const c of l.path) world.tramTrack[c] = 1;
  if (l.mode === 'metro') for (const c of l.path) world.metroTunnel[c] = 1;
}

export function removeLine(world: World, id: number): void {
  const l = world.lines.find((x) => x.id === id);
  if (!l) return;
  world.lines = world.lines.filter((x) => x.id !== id);
  // Vehicles are sold for half their price.
  world.money += l.vehicles * TRANSIT_INFO[l.mode].vehicleCost * 0.5;
  // Tracks and tunnels stay unless no other line uses them.
  if (l.mode === 'tram') rebuildTrackGrid(world, 'tram');
  if (l.mode === 'metro') rebuildTrackGrid(world, 'metro');
  invalidateCommutes(world);
  world.events.emit('transitChanged');
}

function rebuildTrackGrid(world: World, mode: 'tram' | 'metro'): void {
  const grid = mode === 'tram' ? world.tramTrack : world.metroTunnel;
  grid.fill(0);
  for (const l of world.lines) if (l.mode === mode) for (const c of l.path) grid[c] = 1;
}

export function setVehicles(world: World, id: number, n: number): boolean {
  const l = world.lines.find((x) => x.id === id);
  if (!l) return false;
  n = Math.max(1, Math.min(30, n));
  const info = TRANSIT_INFO[l.mode];
  if (n > l.vehicles) {
    const cost = (n - l.vehicles) * info.vehicleCost * transitPriceFactor(world);
    if (cost > world.money) return false;
    world.money -= cost;
  } else world.money += (l.vehicles - n) * info.vehicleCost * 0.5;
  l.vehicles = n;
  world.events.emit('transitChanged');
  return true;
}

/** After road edits: re-route bus/tram lines; lines that lost a stop or a connection are closed. */
export function revalidateLines(world: World): void {
  const closed: string[] = [];
  for (const l of [...world.lines]) {
    const ok = l.stops.every((s) => canPlaceStop(world, l.mode, s));
    const r = ok ? routeLine(world, l.mode, l.stops) : null;
    if (!r) {
      closed.push(lineName(l));
      world.lines = world.lines.filter((x) => x !== l);
      continue;
    }
    l.path = r.path;
    l.stopAt = r.stopAt;
  }
  // Tracks only exist under roads.
  for (let i = 0; i < world.tramTrack.length; i++) if (world.road[i] === RoadType.None) world.tramTrack[i] = 0;
  for (const l of world.lines) layInfrastructure(world, l);
  if (closed.length) world.events.emit('notify', { text: `🚏 ${closed.join(', ')} eingestellt – Haltestelle oder Strecke abgerissen`, kind: 'warn' });
  world.events.emit('transitChanged');
}

function invalidateCommutes(world: World): void {
  for (const b of world.buildings.values()) if (b.kind === 'res') b.commute = null;
}

/** Stops (cell, line, index on the line) within walking distance of a building. */
function stopsNear(world: World, b: Building): { line: TransitLine; k: number; walk: number }[] {
  const out: { line: TransitLine; k: number; walk: number }[] = [];
  const cx = b.x + (b.w - 1) / 2;
  const cz = b.z + (b.d - 1) / 2;
  for (const line of world.lines) {
    let best = -1;
    let bestWalk = Infinity;
    for (let k = 0; k < line.stops.length; k++) {
      const s = line.stops[k];
      const walk = Math.max(0, Math.abs((s % SIZE) - cx) + Math.abs(((s / SIZE) | 0) - cz) - (b.w + b.d) / 4);
      if (walk <= WALK_RADIUS && walk < bestWalk) {
        bestWalk = walk;
        best = k;
      }
    }
    if (best >= 0) out.push({ line, k: best, walk: bestWalk });
  }
  return out;
}

/** Travel time on a line from stop index a to stop index b (in driving direction). */
function rideCost(world: World, l: TransitLine, a: number, b: number): number {
  const info = TRANSIT_INFO[l.mode];
  const from = l.stopAt[a];
  const to = l.stopAt[b];
  const len = l.path.length;
  const cells = (to - from + len) % len || len;
  let jam = 0;
  if (info.jam > 0) {
    for (let j = 0; j < cells; j += 3) jam += Math.min(2, world.traffic[l.path[(from + j) % len]] / 300) * 3;
    jam = (jam / Math.max(1, cells)) * info.jam;
  }
  // Waiting: half the headway. Crowded lines are slower to board.
  const headway = len / (info.speed * Math.max(1, l.vehicles));
  const load = lineCapacity(l) > 0 ? l.riders / lineCapacity(l) : 0;
  const crowd = load > 1 ? 1 + (load - 1) * 0.8 : 1;
  return ((cells / info.speed) * (1 + jam) + headway * 0.5) * crowd;
}

export interface TransitTrip {
  cost: number;
  lines: number[];
}

/** Best public transport trip between two buildings (one transfer allowed), or null. */
export function bestTransitTrip(world: World, home: Building, work: Building): TransitTrip | null {
  if (world.lines.length === 0) return null;
  const A = stopsNear(world, home);
  if (A.length === 0) return null;
  const B = stopsNear(world, work);
  if (B.length === 0) return null;
  let best: TransitTrip | null = null;
  const consider = (cost: number, lines: number[]) => {
    if (!best || cost < best.cost) best = { cost, lines };
  };
  for (const a of A) {
    for (const b of B) {
      const walk = (a.walk + b.walk) * WALK_COST;
      if (a.line === b.line) {
        if (a.k !== b.k) consider(walk + rideCost(world, a.line, a.k, b.k), [a.line.id]);
        continue;
      }
      // One transfer where the two lines share a stop (or stops two cells apart).
      for (let i = 0; i < a.line.stops.length; i++) {
        const si = a.line.stops[i];
        for (let j = 0; j < b.line.stops.length; j++) {
          const sj = b.line.stops[j];
          const d = Math.abs((si % SIZE) - (sj % SIZE)) + Math.abs(((si / SIZE) | 0) - ((sj / SIZE) | 0));
          if (d > 2 || i === a.k || j === b.k) continue;
          consider(walk + d * WALK_COST + TRANSFER_COST + rideCost(world, a.line, a.k, i) + rideCost(world, b.line, j, b.k), [a.line.id, b.line.id]);
        }
      }
    }
  }
  return best;
}

/** Monthly: riders per line from commuters' choices; bus and tram vehicles add a bit of road load. */
export function updateRidership(world: World, flow: Float32Array): void {
  const byId = new Map(world.lines.map((l) => [l.id, l]));
  for (const l of world.lines) l.riders = 0;
  for (const b of world.buildings.values()) {
    if (b.kind !== 'res' || !b.transitLines || !b.transitShare) continue;
    const trips = b.occupants * 0.55 * b.transitShare;
    for (const id of b.transitLines) {
      const l = byId.get(id);
      if (l) l.riders += trips;
    }
  }
  for (const l of world.lines) {
    if (l.mode === 'metro') continue;
    const load = (l.vehicles * (l.mode === 'bus' ? 30 : 20)) / Math.max(1, l.path.length / 10);
    for (const c of l.path) flow[c] += load;
  }
}

export interface TransitBudget {
  fares: number;
  upkeep: number;
}

export function transitBudget(world: World): TransitBudget {
  const fare = 0.55 * (1 - 0.7 * planFactor(world)) * (1 + 0.3 * marketFactor(world));
  let fares = 0;
  let upkeep = 0;
  for (const l of world.lines) {
    fares += Math.min(l.riders, lineCapacity(l)) * fare;
    upkeep += l.vehicles * TRANSIT_INFO[l.mode].upkeep;
  }
  // Stations and tracks cost a little too.
  for (let i = 0; i < world.tramTrack.length; i++) if (world.tramTrack[i] || world.metroTunnel[i]) upkeep += world.metroTunnel[i] ? 0.8 : 0.3;
  return { fares, upkeep };
}

export function transitRiders(world: World): number {
  let n = 0;
  for (const l of world.lines) n += l.riders;
  return n;
}

