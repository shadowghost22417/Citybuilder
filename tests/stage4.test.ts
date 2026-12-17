import { describe, expect, it } from 'vitest';
import { addBuilding, canPlaceBlock, growBuilding, placeRoads } from '../src/world/Actions';
import { RoadType, START_MONEY, SERVICE_INFO, ServiceKind, Terrain, Zone, idx } from '../src/world/constants';
import { World } from '../src/world/World';
import { roadLine } from '../src/roads/Roads';
import { updateLandValue } from '../src/sim/LandValue';
import { FIRE_BURN_DAYS, updateCrime, updateFires } from '../src/sim/Safety';
import { createDistrict, paintDistrict } from '../src/sim/Districts';
import { doctrineAt, meetsDoctrineAt } from '../src/sim/Doctrine';
import { carShare } from '../src/sim/Traffic';
import { levelCap } from '../src/zones/Growth';
import { computeBudget } from '../src/sim/Economy';
import { deserialize, serialize } from '../src/core/SaveLoad';

function flatWorld(): World {
  const w = new World();
  w.money = START_MONEY * 10;
  w.sandbox = true;
  for (let z = 100; z < 104; z++) for (let x = 0; x < 128; x++) w.terrain[idx(x, z)] = Terrain.Water;
  return w;
}

function building(w: World, kind: 'res' | 'com' | 'ind', x: number, z: number, occupants: number, size = 1) {
  const zone = kind === 'res' ? Zone.ResHigh : kind === 'com' ? Zone.ComLow : Zone.Ind;
  const b = addBuilding(w, { kind, x, z, w: size, d: size, rot: 0, zone, level: 1, variant: 0, capacity: occupants, built: 1 });
  b.occupants = occupants;
  b.powered = b.watered = true;
  return b;
}

function service(w: World, kind: ServiceKind, x: number, z: number) {
  const info = SERVICE_INFO[kind];
  const b = addBuilding(w, { kind, x, z, w: info.w, d: info.d, rot: 0, zone: Zone.None, level: 1, variant: 0, capacity: info.jobs, built: 1 });
  b.powered = b.watered = true;
  return b;
}

const rect = (x0: number, z0: number, x1: number, z1: number) => {
  const out: [number, number][] = [];
  for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) out.push([x, z]);
  return out;
};

describe('police and crime', () => {
  it('police coverage lowers crime', () => {
    const w = flatWorld();
    w.stats.population = 4000;
    w.stats.workers = 2200;
    w.stats.employed = 1800;
    const covered = building(w, 'res', 20, 20, 50);
    const open = building(w, 'res', 80, 20, 50);
    service(w, 'police', 22, 22);
    updateLandValue(w);
    expect(w.police[idx(20, 20)]).toBe(1);
    expect(w.police[idx(80, 20)]).toBe(0);
    updateCrime(w);
    updateCrime(w);
    expect(open.crime!).toBeGreaterThan(0.1);
    expect(covered.crime!).toBeLessThan(open.crime! * 0.5);
    expect(w.crime[idx(80, 20)]).toBeGreaterThan(w.crime[idx(20, 20)]);
  });

  it('small towns have no crime', () => {
    const w = flatWorld();
    w.stats.population = 200;
    const b = building(w, 'res', 20, 20, 50);
    updateLandValue(w);
    updateCrime(w);
    expect(b.crime).toBe(0);
  });
});

describe('fires', () => {
  const never = () => 0.99;

  it('burn down buildings without a fire station', () => {
    const w = flatWorld();
    w.stats.population = 1000;
    const b = building(w, 'res', 20, 20, 30);
    updateLandValue(w);
    b.fire = 1;
    for (let d = 0; d < FIRE_BURN_DAYS + 1; d++) updateFires(w, never);
    expect(w.buildings.has(b.id)).toBe(false);
    expect(w.stats.burnedDown).toBe(1);
  });

  it('are put out by the fire brigade', () => {
    const w = flatWorld();
    w.stats.population = 1000;
    const b = building(w, 'res', 20, 20, 30);
    service(w, 'fire', 23, 20);
    updateLandValue(w);
    expect(w.fireCover[idx(20, 20)]).toBe(1);
    b.fire = 1;
    for (let d = 0; d < FIRE_BURN_DAYS + 2; d++) updateFires(w, never);
    expect(w.buildings.has(b.id)).toBe(true);
    expect(b.fire).toBe(0);
  });

  it('can be switched off', () => {
    const w = flatWorld();
    w.stats.population = 1000;
    w.fires = false;
    const b = building(w, 'ind', 20, 20, 30);
    updateFires(w, () => 0);
    expect(b.fire ?? 0).toBe(0);
  });
});

describe('hospitals and universities', () => {
  it('cover their radius', () => {
    const w = flatWorld();
    service(w, 'hospital', 30, 30);
    service(w, 'university', 60, 30);
    service(w, 'school', 60, 60);
    updateLandValue(w);
    expect(w.health[idx(32, 32)]).toBe(1);
    expect(w.health[idx(90, 90)]).toBe(0);
    expect(w.education[idx(62, 31)] & 2).toBe(2);
    expect(w.education[idx(61, 61)] & 1).toBe(1);
  });
});

describe('districts', () => {
  it('can have their own doctrine', () => {
    const w = flatWorld();
    w.sandbox = false;
    w.doctrineUnlocked = true;
    w.doctrine = 0;
    const d = createDistrict(w)!;
    paintDistrict(w, rect(10, 10, 30, 30), d.id);
    d.policy.doctrine = 'plan';
    expect(doctrineAt(w, idx(20, 20))).toBeLessThanOrEqual(-70);
    expect(doctrineAt(w, idx(50, 50))).toBe(0);
    // Plan-only blocks only inside the district.
    expect(meetsDoctrineAt(w, 'plan', idx(20, 20))).toBe(true);
    expect(meetsDoctrineAt(w, 'plan', idx(50, 50))).toBe(false);
    expect(carShare(w, idx(20, 20))).toBeLessThan(carShare(w, idx(50, 50)));
    const inside = growBuilding(w, 'res', Zone.ResHigh, 20, 20, 1, 1, 0, 1);
    const outside = growBuilding(w, 'res', Zone.ResHigh, 50, 50, 1, 1, 0, 1);
    expect(inside.style).toBe('plan');
    expect(outside.style).toBe('neutral');
  });

  it('need the doctrine to be unlocked for their own doctrine', () => {
    const w = flatWorld();
    w.doctrineUnlocked = false;
    const d = createDistrict(w)!;
    paintDistrict(w, rect(10, 10, 20, 20), d.id);
    d.policy.doctrine = 'markt';
    expect(doctrineAt(w, idx(15, 15))).toBe(0);
  });

  it('enforce a highrise ban', () => {
    const w = flatWorld();
    w.sandbox = false;
    placeRoads(w, roadLine(5, 15, 40, 15), RoadType.Street);
    const d = createDistrict(w)!;
    paintDistrict(w, rect(5, 10, 40, 20), d.id);
    d.policy.highriseBan = true;
    const b = building(w, 'res', 20, 16, 50, 2);
    expect(levelCap(w, b, true)).toBe(2);
    expect(canPlaceBlock(w, 'p9', 10, 16, false).ok).toBe(false);
    expect(canPlaceBlock(w, 'p5', 10, 16, false).ok).toBe(true);
    d.policy.highriseBan = false;
    expect(canPlaceBlock(w, 'p9', 10, 16, false).ok).toBe(true);
  });

  it('change taxes and car use', () => {
    const w = flatWorld();
    building(w, 'res', 20, 20, 100);
    const before = computeBudget(w).incomeRes;
    const d = createDistrict(w)!;
    paintDistrict(w, rect(15, 15, 25, 25), d.id);
    d.policy.taxDelta = 3;
    expect(computeBudget(w).incomeRes).toBeGreaterThan(before);
    const car = carShare(w, idx(20, 20));
    d.policy.carLimit = true;
    expect(carShare(w, idx(20, 20))).toBeCloseTo(car * 0.5);
  });

  it('disappear when all their cells are removed', () => {
    const w = flatWorld();
    const d = createDistrict(w)!;
    paintDistrict(w, rect(10, 10, 12, 12), d.id);
    expect(w.districts).toHaveLength(1);
    paintDistrict(w, rect(0, 0, 20, 20), 0);
    expect(w.districts).toHaveLength(0);
  });

  it('do not cover water', () => {
    const w = flatWorld();
    const d = createDistrict(w)!;
    paintDistrict(w, rect(10, 98, 10, 105), d.id);
    expect(w.district[idx(10, 99)]).toBe(d.id);
    expect(w.district[idx(10, 101)]).toBe(0);
  });
});

describe('save format v3', () => {
  it('keeps districts and the fire switch, and loads older saves', () => {
    const w = flatWorld();
    const d = createDistrict(w)!;
    paintDistrict(w, rect(10, 10, 20, 20), d.id);
    d.name = 'Testviertel';
    d.policy.highriseBan = true;
    w.fires = false;
    const json = serialize(w);
    const w2 = new World();
    deserialize(w2, json);
    expect(w2.districts[0].name).toBe('Testviertel');
    expect(w2.districts[0].policy.highriseBan).toBe(true);
    expect(w2.district[idx(15, 15)]).toBe(d.id);
    expect(w2.fires).toBe(false);

    const old = JSON.parse(json);
    delete old.district;
    delete old.districts;
    delete old.nextDistrictId;
    delete old.fires;
    old.v = 2;
    const w3 = new World();
    w3.district[idx(1, 1)] = 5;
    deserialize(w3, JSON.stringify(old));
    expect(w3.districts).toHaveLength(0);
    expect(w3.district[idx(1, 1)]).toBe(0);
    expect(w3.fires).toBe(true);
  });
});
