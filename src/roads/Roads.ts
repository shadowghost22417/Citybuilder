import { RoadType, SIZE, ZONE_DEPTH, Terrain, idx, inBounds } from '../world/constants';
import type { World } from '../world/World';

/** Cells of an L-shaped road from (x0,z0) to (x1,z1): along the longer axis first. */
export function roadLine(x0: number, z0: number, x1: number, z1: number): [number, number][] {
  const cells: [number, number][] = [];
  const dx = Math.sign(x1 - x0);
  const dz = Math.sign(z1 - z0);
  const xFirst = Math.abs(x1 - x0) >= Math.abs(z1 - z0);
  let x = x0;
  let z = z0;
  cells.push([x, z]);
  if (xFirst) {
    while (x !== x1) { x += dx; cells.push([x, z]); }
    while (z !== z1) { z += dz; cells.push([x, z]); }
  } else {
    while (z !== z1) { z += dz; cells.push([x, z]); }
    while (x !== x1) { x += dx; cells.push([x, z]); }
  }
  return cells;
}

export const DIRS: [number, number][] = [
  [0, -1], // N (bit 1)
  [1, 0], // E (bit 2)
  [0, 1], // S (bit 4)
  [-1, 0], // W (bit 8)
];

/** Bitmask of road neighbours: N=1, E=2, S=4, W=8. */
export function roadMask(world: World, x: number, z: number): number {
  let m = 0;
  for (let d = 0; d < 4; d++) {
    const nx = x + DIRS[d][0];
    const nz = z + DIRS[d][1];
    if (inBounds(nx, nz) && world.road[idx(nx, nz)] !== RoadType.None) m |= 1 << d;
  }
  return m;
}

/** Multi-source BFS from all road cells: distance + nearest road cell for every land cell. */
export function recomputeRoadAccess(world: World): void {
  const { road, roadDist, roadAccess, terrain } = world;
  roadDist.fill(255);
  roadAccess.fill(-1);
  const queue = new Int32Array(SIZE * SIZE);
  let head = 0;
  let tail = 0;
  for (let i = 0; i < road.length; i++) {
    if (road[i] !== RoadType.None) {
      roadDist[i] = 0;
      roadAccess[i] = i;
      queue[tail++] = i;
    }
  }
  while (head < tail) {
    const i = queue[head++];
    const dist = roadDist[i];
    if (dist >= ZONE_DEPTH) continue;
    const x = i % SIZE;
    const z = (i / SIZE) | 0;
    for (const [dx, dz] of DIRS) {
      const nx = x + dx;
      const nz = z + dz;
      if (!inBounds(nx, nz)) continue;
      const j = idx(nx, nz);
      if (roadDist[j] !== 255 || terrain[j] === Terrain.Water) continue;
      roadDist[j] = dist + 1;
      roadAccess[j] = roadAccess[i];
      queue[tail++] = j;
    }
  }
}
