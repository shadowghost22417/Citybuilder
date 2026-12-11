import { describe, expect, it } from 'vitest';
import { canPlaceBlock, placeBlock, placeRoads, placeService } from '../src/world/Actions';
import { RoadType, START_MONEY, Terrain, idx } from '../src/world/constants';
import { World } from '../src/world/World';
import { roadLine } from '../src/roads/Roads';
import { Simulation } from '../src/sim/Simulation';
import { buildMikrorayon, planMikrorayon } from '../src/zones/Mikrorayon';
import { carShare } from '../src/sim/Traffic';
import { updateDoctrine } from '../src/sim/Doctrine';
import { maxLevel } from '../src/buildings/Catalog';
import { monthlyBuildingUpdate } from '../src/zones/Growth';
import { growBuilding } from '../src/world/Actions';
import { Zone } from '../src/world/constants';

function flatWorld(): World {
  const w = new World();
  w.money = START_MONEY * 10;
  for (let z = 100; z < 104; z++) for (let x = 0; x < 128; x++) w.terrain[idx(x, z)] = Terrain.Water;
  return w;
}

describe('panel blocks (Plattenbau)', () => {
  it('needs a road and fills with residents', () => {
    const w = flatWorld();
    expect(canPlaceBlock(w, 'p5', 20, 20, false).ok).toBe(false);
    placeRoads(w, roadLine(10, 30, 60, 30), RoadType.Street);
    expect(placeBlock(w, 'p5', 20, 31, false).ok).toBe(true);
    expect(placeBlock(w, 'p9', 30, 32, false).ok).toBe(true);
    // Rotated block runs along z.
    expect(placeBlock(w, 'p9', 40, 31, true).ok).toBe(true);
    const rotated = [...w.buildings.values()].find((b) => b.x === 40)!;
    expect([rotated.w, rotated.d]).toEqual([1, 4]);
    expect(rotated.rot % 2).toBe(1);
    placeRoads(w, roadLine(10, 30, 10, 99), RoadType.Street);
    placeService(w, 'power', 12, 40);
    expect(placeService(w, 'water', 11, 98).ok).toBe(true);
    const sim = new Simulation(w, 1);
    for (let i = 0; i < 90; i++) sim.stepDay();
    expect(w.stats.population).toBeGreaterThan(200);
    // Regression: cells on both sides of a supplied road get water and power.
    expect(w.water[idx(20, 29)]).toBe(1);
    expect(w.water[idx(20, 31)]).toBe(1);
    expect([...w.buildings.values()].filter((b) => b.blueprint).every((b) => b.powered && b.watered)).toBe(true);
  });

  it('plan-only blocks need the plan doctrine', () => {
    const w = flatWorld();
    placeRoads(w, roadLine(10, 30, 60, 30), RoadType.Street);
    expect(canPlaceBlock(w, 'riegel', 20, 31, false).ok).toBe(false);
    w.doctrine = -50;
    expect(canPlaceBlock(w, 'riegel', 20, 31, false).ok).toBe(true);
  });
});

describe('Mikrorayon', () => {
  it('plans ring road, blocks, school, shop and parks', () => {
    const w = flatWorld();
    w.doctrine = -60;
    const layout = planMikrorayon(w, 20, 20, 39, 39);
    const types = layout.items.map((i) => (i.type === 'service' ? i.kind : i.type));
    expect(types).toContain('road');
    expect(types).toContain('block');
    expect(types).toContain('school');
    expect(types).toContain('store');
    expect(types).toContain('park');
    expect(layout.residents).toBeGreaterThan(2000);
    const money = w.money;
    expect(buildMikrorayon(w, layout)).toBe(true);
    const blocks = [...w.buildings.values()].filter((b) => b.blueprint);
    expect(blocks.length).toBe(layout.items.filter((i) => i.type === 'block').length);
    expect(money - w.money).toBe(layout.cost);
  });

  it('refuses areas that are too small', () => {
    const w = flatWorld();
    w.doctrine = -60;
    expect(planMikrorayon(w, 20, 20, 25, 25).ok).toBe(false);
  });
});

describe('doctrine', () => {
  it('unlocks with population, moves gradually and starts a five-year plan', () => {
    const w = flatWorld();
    w.doctrineTarget = -100;
    updateDoctrine(w, 100);
    expect(w.doctrineUnlocked).toBe(false);
    expect(w.doctrine).toBe(0);
    w.stats.population = 1500;
    updateDoctrine(w, 100);
    expect(w.doctrineUnlocked).toBe(true);
    expect(w.doctrine).toBe(-10);
    for (let i = 0; i < 3; i++) updateDoctrine(w, 100);
    expect(w.doctrine).toBe(-40);
    expect(w.plan).not.toBeNull();
    expect(carShare(w)).toBeLessThan(0.8);
  });

  it('skyscrapers only in market cities on big lots', () => {
    expect(maxLevel(true, 4, 0.5)).toBe(4);
    expect(maxLevel(true, 4, 0)).toBe(3);
    expect(maxLevel(true, 1, 1)).toBe(3);
    expect(maxLevel(false, 4, 1)).toBe(3);
  });

  it('a thriving level-3 tower becomes a skyscraper in a market city', () => {
    const w = flatWorld();
    placeRoads(w, roadLine(10, 30, 60, 30), RoadType.Street);
    const b = growBuilding(w, 'com', Zone.ComHigh, 20, 31, 2, 3, 0, 1);
    Object.assign(b, { built: 1, powered: true, watered: true, happiness: 0.8 });
    b.occupants = b.capacity;
    for (let dz = 0; dz < 2; dz++) for (let dx = 0; dx < 2; dx++) w.landValue[idx(20 + dx, 31 + dz)] = 0.85;
    monthlyBuildingUpdate(w, () => 0);
    expect(b.level).toBe(3);
    w.doctrine = 60;
    monthlyBuildingUpdate(w, () => 0);
    expect(b.level).toBe(4);
    expect(b.capacity).toBeGreaterThan(600);
  });

  it('kombinat requires plan, boerse requires market', () => {
    const w = flatWorld();
    expect(placeService(w, 'kombinat', 20, 20).ok).toBe(false);
    expect(placeService(w, 'boerse', 40, 20).ok).toBe(false);
    w.doctrine = -50;
    expect(placeService(w, 'kombinat', 20, 20).ok).toBe(true);
    w.doctrine = 50;
    expect(placeService(w, 'boerse', 40, 20).ok).toBe(true);
  });
});

