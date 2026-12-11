import { SERVICE_INFO, SIZE, Terrain, idx } from '../world/constants';
import { ROAD_INFO, RoadType } from '../world/constants';
import type { World } from '../world/World';

function splat(grid: Float32Array, cx: number, cz: number, radius: number, amount: number): void {
  const r = Math.ceil(radius);
  for (let z = Math.max(0, Math.floor(cz) - r); z <= Math.min(SIZE - 1, Math.floor(cz) + r); z++) {
    for (let x = Math.max(0, Math.floor(cx) - r); x <= Math.min(SIZE - 1, Math.floor(cx) + r); x++) {
      const d = Math.hypot(x + 0.5 - cx, z + 0.5 - cz);
      if (d > radius) continue;
      grid[idx(x, z)] += amount * (1 - d / radius);
    }
  }
}

/** Pollution from industry and power plants, then land value from amenities and nuisances. */
export function updateLandValue(world: World): void {
  const pol = world.pollution;
  pol.fill(0);
  const lv = world.landValue;
  const bonus = new Float32Array(SIZE * SIZE);
  for (const b of world.buildings.values()) {
    const cx = b.x + b.w / 2;
    const cz = b.z + b.d / 2;
    if (b.kind === 'ind') splat(pol, cx, cz, 5 + b.w * 2, 0.35 * b.w);
    else if (b.kind === 'power') splat(pol, cx, cz, 11, 1.0);
    else if (b.kind === 'park') splat(bonus, cx, cz, SERVICE_INFO.park.radius, 0.22);
    else if (b.kind === 'com' && b.occupants > 0) splat(bonus, cx, cz, 4, 0.04 * b.level);
  }
  // Water views.
  for (let z = 0; z < SIZE; z++) {
    for (let x = 0; x < SIZE; x++) {
      if (world.terrain[idx(x, z)] !== Terrain.Water) continue;
      const edge =
        (x > 0 && world.terrain[idx(x - 1, z)] === Terrain.Land) ||
        (x < SIZE - 1 && world.terrain[idx(x + 1, z)] === Terrain.Land) ||
        (z > 0 && world.terrain[idx(x, z - 1)] === Terrain.Land) ||
        (z < SIZE - 1 && world.terrain[idx(x, z + 1)] === Terrain.Land);
      if (edge) splat(bonus, x + 0.5, z + 0.5, 5, 0.06);
    }
  }
  // Traffic noise.
  const noise = new Float32Array(SIZE * SIZE);
  for (let i = 0; i < world.road.length; i++) {
    const t = world.road[i] as RoadType;
    if (t === RoadType.None) continue;
    const c = world.traffic[i] / ROAD_INFO[t].capacity;
    if (c > 0.6) splat(noise, (i % SIZE) + 0.5, ((i / SIZE) | 0) + 0.5, 3, (c - 0.6) * 0.25);
  }
  for (let i = 0; i < lv.length; i++) {
    pol[i] = Math.min(1, pol[i]);
    const utilities = (world.power[i] ? 0.06 : 0) + (world.water[i] ? 0.06 : 0);
    const v = 0.22 + Math.min(0.4, bonus[i]) + utilities - pol[i] * 0.55 - Math.min(0.25, noise[i]);
    lv[i] = Math.max(0, Math.min(1, v));
  }
}
