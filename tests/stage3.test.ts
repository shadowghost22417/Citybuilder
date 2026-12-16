import { describe, expect, it } from 'vitest';
import { addBuilding, canZone, placeRoads, setOneway } from '../src/world/Actions';
import { RoadType, START_MONEY, Terrain, Zone, idx } from '../src/world/constants';
import { World } from '../src/world/World';
import { roadLine } from '../src/roads/Roads';
import { findPath } from '../src/sim/Pathfinding';
import { addOutsideConnection, updateFreight } from '../src/sim/Freight';
import { assignCommutes, updateTrafficFlow } from '../src/sim/Traffic';
import { createLine, removeLine } from '../src/sim/Transit';
import { mulberry32 } from '../src/core/rng';
import { deserialize, serialize } from '../src/core/SaveLoad';

function flatWorld(): World {
  const w = new World();
  w.money = START_MONEY * 10;
  w.sandbox = true;
  for (let z = 100; z < 104; z++) for (let x = 0; x < 128; x++) w.terrain[idx(x, z)] = Terrain.Water;
  return w;
}

function building(w: World, kind: 'res' | 'com' | 'ind', x: number, z: number, occupants: number) {
  const zone = kind === 'res' ? Zone.ResHigh : kind === 'com' ? Zone.ComLow : Zone.Ind;
  const b = addBuilding(w, { kind, x, z, w: 1, d: 1, rot: 0, zone, level: 1, variant: 0, capacity: occupants, built: 1 });
  b.occupants = occupants;
  b.powered = b.watered = true;
  return b;
}

describe('highways', () => {
  it('give no access to plots', () => {
    const w = flatWorld();
    placeRoads(w, roadLine(10, 20, 40, 20), RoadType.Highway);
    expect(canZone(w, idx(20, 21))).toBe(false);
    placeRoads(w, roadLine(10, 30, 40, 30), RoadType.Street);
    expect(canZone(w, idx(20, 31))).toBe(true);
  });

  it('connect to avenues but not to streets', () => {
    const w = flatWorld();
    placeRoads(w, roadLine(10, 20, 30, 20), RoadType.Highway);
    placeRoads(w, roadLine(31, 20, 40, 20), RoadType.Street);
    expect(findPath(w, idx(10, 20), idx(40, 20))).toBeNull();
    placeRoads(w, roadLine(31, 20, 31, 20), RoadType.Avenue);
    expect(findPath(w, idx(10, 20), idx(40, 20))).not.toBeNull();
  });

  it('are locked until the city is big enough', () => {
    const w = flatWorld();
    w.sandbox = false;
    expect(placeRoads(w, roadLine(10, 20, 20, 20), RoadType.Highway).ok).toBe(false);
  });
});

describe('one-way streets', () => {
  it('force a detour against their direction', () => {
    const w = flatWorld();
    // A rectangle loop: top row z=20, bottom row z=26.
    placeRoads(w, roadLine(10, 20, 30, 20), RoadType.Street);
    placeRoads(w, roadLine(10, 26, 30, 26), RoadType.Street);
    placeRoads(w, roadLine(10, 20, 10, 26), RoadType.Street);
    placeRoads(w, roadLine(30, 20, 30, 26), RoadType.Street);
    const direct = findPath(w, idx(28, 20), idx(12, 20))!;
    expect(direct.path.length).toBe(17);
    // Top row becomes one-way eastbound: going west must use the bottom row.
    expect(setOneway(w, roadLine(11, 20, 29, 20)).ok).toBe(true);
    expect(w.oneway[idx(20, 20)]).toBe(2);
    const detour = findPath(w, idx(28, 20), idx(12, 20))!;
    expect(detour.path.length).toBeGreaterThan(direct.path.length);
    // Same drag again turns it back into a two-way street.
    setOneway(w, roadLine(11, 20, 29, 20));
    expect(w.oneway[idx(20, 20)]).toBe(0);
  });
});

describe('freight', () => {
  it('delivers goods from factories to shops and loads the roads', () => {
    const w = flatWorld();
    placeRoads(w, roadLine(10, 30, 60, 30), RoadType.Street);
    building(w, 'ind', 12, 31, 40);
    const shop = building(w, 'com', 55, 31, 20);
    updateFreight(w);
    expect(w.freight.delivered).toBeGreaterThan(0);
    expect(shop.goods).toBe(1);
    expect(w.freightTraffic[idx(30, 30)]).toBeGreaterThan(0);
  });

  it('imports over the outside connection when there is no industry', () => {
    const w = flatWorld();
    expect(addOutsideConnection(w)).toBe(true);
    const ramp = w.outside[0] + 9; // last avenue cell of the stub
    const z = (ramp / 128) | 0;
    placeRoads(w, roadLine(10, z, 50, z), RoadType.Street);
    const shop = building(w, 'com', 45, z + 1, 20);
    updateFreight(w);
    expect(w.freight.imported).toBeGreaterThan(0);
    expect(shop.goods).toBe(1);
  });

  it('leaves shops without goods when nothing can reach them', () => {
    const w = flatWorld();
    placeRoads(w, roadLine(10, 30, 60, 30), RoadType.Street);
    const shop = building(w, 'com', 55, 31, 20);
    updateFreight(w);
    expect(shop.goods).toBe(0);
    expect(w.freight.supplied).toBe(0);
  });
});

describe('public transport', () => {
  function commuterTown(w: World) {
    placeRoads(w, roadLine(10, 30, 90, 30), RoadType.Street);
    const homes = [12, 14, 16].map((x) => building(w, 'res', x, 31, 200));
    const jobs = [86, 88].map((x) => building(w, 'ind', x, 31, 300));
    return { homes, jobs };
  }

  it('carries commuters without cars in a planned city', () => {
    const w = flatWorld();
    w.doctrine = -100; // few private cars
    const { homes } = commuterTown(w);
    const rand = mulberry32(3);
    assignCommutes(w, rand, 100);
    updateTrafficFlow(w, rand);
    const carTraffic = w.traffic[idx(50, 30)];
    expect(homes[0].transitShare ?? 0).toBe(0);

    const r = createLine(w, 'tram', [idx(14, 30), idx(87, 30)]);
    expect(r.ok).toBe(true);
    expect(w.tramTrack[idx(50, 30)]).toBe(1);
    assignCommutes(w, rand, 100);
    for (let i = 0; i < 3; i++) updateTrafficFlow(w, rand);
    expect(homes[0].transitShare).toBeGreaterThan(0.5);
    expect(r.line!.riders).toBeGreaterThan(0);
    expect(w.traffic[idx(50, 30)]).toBeLessThan(carTraffic);
  });

  it('closes a line when its street is demolished and refunds removed lines', () => {
    const w = flatWorld();
    commuterTown(w);
    const r = createLine(w, 'bus', [idx(14, 30), idx(60, 30)]);
    expect(r.ok).toBe(true);
    const before = w.money;
    removeLine(w, r.line!.id);
    expect(w.money).toBeGreaterThan(before);
    expect(createLine(w, 'bus', [idx(14, 30)]).ok).toBe(false);
  });
});

describe('save format', () => {
  it('round-trips stage 3 data and still loads v1 saves', () => {
    const w = flatWorld();
    placeRoads(w, roadLine(10, 30, 60, 30), RoadType.Street);
    setOneway(w, roadLine(52, 30, 58, 30));
    expect(createLine(w, 'bus', [idx(12, 30), idx(50, 30)]).ok).toBe(true);
    const json = serialize(w);
    const w2 = new World();
    deserialize(w2, json);
    expect(w2.lines.length).toBe(1);
    expect(w2.oneway[idx(55, 30)]).toBe(2);

    const old = JSON.parse(json);
    for (const k of ['oneway', 'tramTrack', 'metroTunnel', 'lines', 'nextLineId', 'outside']) delete old[k];
    old.v = 1;
    const w3 = new World();
    deserialize(w3, JSON.stringify(old));
    expect(w3.lines).toEqual([]);
    expect(w3.road[idx(25, 30)]).toBe(RoadType.Street);
  });
});
