import { fbm, hash2 } from '../core/rng';
import { SIZE, Terrain, idx } from './constants';
import type { World } from './World';
import { addOutsideConnection } from '../sim/Freight';

export interface MapShape {
  riverCenter(x: number): number;
  riverHalfWidth(x: number): number;
  height(x: number, z: number): number;
}

export function makeShape(seed: number): MapShape {
  const p1 = hash2(seed, 1) * 6.28;
  const p2 = hash2(seed, 2) * 6.28;
  const base = SIZE * (0.6 + hash2(seed, 3) * 0.15);
  const riverCenter = (x: number) => base + 13 * Math.sin(x / 23 + p1) + 5 * Math.sin(x / 9 + p2);
  const riverHalfWidth = (x: number) => 3.4 + 1.3 * Math.sin(x / 31 + p2);
  const height = (x: number, z: number) => {
    const d = Math.abs(z - riverCenter(x)) - riverHalfWidth(x);
    let h = d < 0 ? Math.max(-1.1, d * 0.55) - 0.05 : 0;
    // Hills outside the buildable area frame the map.
    const ox = Math.max(0, -x, x - SIZE);
    const oz = Math.max(0, -z, z - SIZE);
    const out = Math.hypot(ox, oz);
    if (out > 4) {
      const bank = Math.min(1, Math.max(0, d / 10));
      h += bank * Math.min(1, (out - 4) / 30) * (2 + 14 * fbm(x / 28, z / 28, seed + 9));
    }
    return h;
  };
  return { riverCenter, riverHalfWidth, height };
}

export function generateMap(world: World, seed: number): void {
  world.seed = seed;
  const shape = makeShape(seed);
  for (let z = 0; z < SIZE; z++) {
    for (let x = 0; x < SIZE; x++) {
      const i = idx(x, z);
      const h = shape.height(x + 0.5, z + 0.5);
      world.terrain[i] = h < -0.02 ? Terrain.Water : Terrain.Land;
      if (world.terrain[i] === Terrain.Land) {
        const f = fbm(x / 14, z / 14, seed + 3);
        if (f > 0.6 || (f > 0.52 && hash2(x, z, seed) > 0.6)) world.tree[i] = 1 + Math.floor(hash2(z, x, seed) * 3);
      }
    }
  }
  addOutsideConnection(world);
}
