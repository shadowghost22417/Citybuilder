import { ONEWAY_CAPACITY, ROAD_INFO, RoadType, SIZE, ZONE_DEPTH, Terrain, idx, inBounds, roadsConnect } from '../world/constants';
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

/** Bitmask of connected road neighbours: N=1, E=2, S=4, W=8. */
export function roadMask(world: World, x: number, z: number): number {
  let m = 0;
  const self = world.road[idx(x, z)] as RoadType;
  for (let d = 0; d < 4; d++) {
    const nx = x + DIRS[d][0];
    const nz = z + DIRS[d][1];
    if (!inBounds(nx, nz)) continue;
    const other = world.road[idx(nx, nz)] as RoadType;
    if (self === RoadType.None ? other !== RoadType.None : roadsConnect(self, other)) m |= 1 << d;
  }
  return m;
}

/** Effective capacity of a road cell (one-way streets carry more). */
export function roadCapacity(world: World, i: number): number {
  const t = world.road[i] as RoadType;
  if (t === RoadType.None) return 1;
  return ROAD_INFO[t].capacity * (world.oneway[i] ? ONEWAY_CAPACITY : 1);
}

/**
 * Whether traffic may drive from cell `from` to its neighbour `to` in direction `d` (index into DIRS).
 * Highways join only avenues; one-way streets forbid driving against their arrow (turning off is fine).
 */
export function canDrive(world: World, from: number, to: number, d: number): boolean {
  const a = world.road[from] as RoadType;
  const b = world.road[to] as RoadType;
  if (!roadsConnect(a, b)) return false;
  const back = (d + 2) % 4;
  if (world.oneway[to] && world.oneway[to] - 1 === back) return false;
  if (world.oneway[from] && world.oneway[from] - 1 === back) return false;
  return true;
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
    // Highways give no access to plots.
    if (road[i] !== RoadType.None && road[i] !== RoadType.Highway) {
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
      if (roadDist[j] !== 255 || terrain[j] === Terrain.Water || road[j] === RoadType.Highway) continue;
      roadDist[j] = dist + 1;
      roadAccess[j] = roadAccess[i];
      queue[tail++] = j;
    }
  }
}
