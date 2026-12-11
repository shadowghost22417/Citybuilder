import { describe, expect, it } from 'vitest';
import { placeRoads, placeService, setZone, bulldoze } from '../src/world/Actions';
import { RoadType, START_MONEY, Terrain, Zone, idx } from '../src/world/constants';
import { World } from '../src/world/World';
import { roadLine } from '../src/roads/Roads';
import { findPath } from '../src/sim/Pathfinding';
import { Simulation } from '../src/sim/Simulation';
import { computeBudget } from '../src/sim/Economy';
import { deserialize, serialize } from '../src/core/SaveLoad';

function flatWorld(): World {
  const w = new World();
  w.money = START_MONEY;
  // A small lake for the water pump.
  for (let z = 36; z < 40; z++) for (let x = 30; x < 34; x++) w.terrain[idx(x, z)] = Terrain.Water;
  return w;
}

function rect(x0: number, z0: number, x1: number, z1: number): [number, number][] {
  const out: [number, number][] = [];
  for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) out.push([x, z]);
  return out;
}

describe('roads', () => {
  it('builds L-shaped lines along the longer axis first', () => {
    const cells = roadLine(0, 0, 3, 1);
    expect(cells).toEqual([[0, 0], [1, 0], [2, 0], [3, 0], [3, 1]]);
  });

  it('charges money and computes road access depth', () => {
    const w = flatWorld();
    const r = placeRoads(w, roadLine(10, 20, 40, 20), RoadType.Street);
    expect(r.ok).toBe(true);
    expect(w.money).toBe(START_MONEY - 31 * 20);
    expect(w.roadDist[idx(20, 23)]).toBe(3);
    expect(w.roadDist[idx(20, 24)]).toBe(255);
  });

  it('does not build roads on water', () => {
    const w = flatWorld();
    placeRoads(w, roadLine(28, 37, 36, 37), RoadType.Street);
    expect(w.road[idx(31, 37)]).toBe(RoadType.None);
    expect(w.road[idx(35, 37)]).toBe(RoadType.Street);
  });

  it('bulldozing removes roads and refunds half', () => {
    const w = flatWorld();
    placeRoads(w, roadLine(10, 10, 19, 10), RoadType.Street);
    const before = w.money;
    bulldoze(w, rect(10, 10, 19, 10));
    expect(w.road[idx(12, 10)]).toBe(RoadType.None);
    expect(w.money).toBe(before - 10 * 5 + 10 * 10);
  });
});

describe('pathfinding', () => {
  it('finds a route over a road network and prefers avenues when congested', () => {
    const w = flatWorld();
    placeRoads(w, roadLine(10, 10, 30, 10), RoadType.Street);
    placeRoads(w, roadLine(10, 10, 10, 20), RoadType.Street);
    placeRoads(w, roadLine(10, 20, 30, 20), RoadType.Avenue);
    placeRoads(w, roadLine(30, 10, 30, 20), RoadType.Street);
    const a = idx(10, 15);
    const b = idx(30, 15);
    const res = findPath(w, a, b)!;
    expect(res).not.toBeNull();
    expect(res.path[0]).toBe(a);
    expect(res.path[res.path.length - 1]).toBe(b);
    // Jam the northern street; the route should switch to the avenue.
    for (let x = 11; x < 30; x++) w.traffic[idx(x, 10)] = 1000;
    const res2 = findPath(w, a, b)!;
    expect(res2.path).toContain(idx(20, 20));
    expect(findPath(w, a, idx(50, 50))).toBeNull();
  });
});

describe('growth', () => {
  it('needs power and water before zones grow', () => {
    const w = flatWorld();
    placeRoads(w, roadLine(10, 30, 60, 30), RoadType.Street);
    setZone(w, rect(10, 31, 60, 33), Zone.ResLow);
    setZone(w, rect(10, 27, 30, 29), Zone.Ind);
    setZone(w, rect(31, 27, 60, 29), Zone.ComLow);
    const sim = new Simulation(w, 1);
    for (let i = 0; i < 40; i++) sim.stepDay();
    expect(w.buildings.size).toBe(0);

    expect(placeService(w, 'power', 40, 40).ok).toBe(true);
    expect(placeService(w, 'water', 34, 37).ok).toBe(true);
    for (let i = 0; i < 240; i++) sim.stepDay();
    const kinds = [...w.buildings.values()].map((b) => b.kind);
    expect(kinds.filter((k) => k === 'res').length).toBeGreaterThan(10);
    expect(kinds).toContain('ind');
    expect(w.stats.population).toBeGreaterThan(50);
    // Commuters create traffic.
    let flow = 0;
    for (let i = 0; i < w.traffic.length; i++) flow += w.traffic[i];
    expect(flow).toBeGreaterThan(0);
  });

  it('water pump must be next to water', () => {
    const w = flatWorld();
    expect(placeService(w, 'water', 50, 50).ok).toBe(false);
    expect(placeService(w, 'water', 34, 37).ok).toBe(true);
  });
});

describe('economy & save', () => {
  it('taxes scale income and save/load round-trips', () => {
    const w = flatWorld();
    placeRoads(w, roadLine(10, 30, 60, 30), RoadType.Street);
    setZone(w, rect(10, 31, 60, 33), Zone.ResLow);
    placeService(w, 'power', 40, 40);
    placeService(w, 'water', 34, 37);
    const sim = new Simulation(w, 2);
    for (let i = 0; i < 120; i++) sim.stepDay();
    const low = computeBudget(w).incomeRes;
    w.taxes.res = 18;
    expect(computeBudget(w).incomeRes).toBeCloseTo(low * 2, 5);
    const json = serialize(w);
    const w2 = new World();
    deserialize(w2, json);
    expect(w2.buildings.size).toBe(w.buildings.size);
    expect(w2.road[idx(20, 30)]).toBe(RoadType.Street);
    expect(w2.money).toBe(w.money);
  });
});
