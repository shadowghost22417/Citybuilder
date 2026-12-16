import { ROAD_INFO, RoadType, SIZE } from '../world/constants';
import { canDrive, roadCapacity } from '../roads/Roads';
import type { World } from '../world/World';

/** Cost of driving through a road cell, rising steeply with congestion. */
export function cellCost(world: World, i: number): number {
  const type = world.road[i] as RoadType;
  if (type === RoadType.None) return Infinity;
  const info = ROAD_INFO[type];
  const c = world.traffic[i] / roadCapacity(world, i);
  return (1 / info.speed) * (1 + 0.8 * c * c);
}

class MinHeap {
  private items: number[] = [];
  private prio: number[] = [];
  get size() { return this.items.length; }
  push(item: number, p: number) {
    const a = this.items;
    const b = this.prio;
    a.push(item);
    b.push(p);
    let n = a.length - 1;
    while (n > 0) {
      const parent = (n - 1) >> 1;
      if (b[parent] <= b[n]) break;
      [a[parent], a[n]] = [a[n], a[parent]];
      [b[parent], b[n]] = [b[n], b[parent]];
      n = parent;
    }
  }
  pop(): number {
    const a = this.items;
    const b = this.prio;
    const top = a[0];
    const lastI = a.pop()!;
    const lastP = b.pop()!;
    if (a.length > 0) {
      a[0] = lastI;
      b[0] = lastP;
      let n = 0;
      for (;;) {
        const l = 2 * n + 1;
        const r = l + 1;
        let m = n;
        if (l < a.length && b[l] < b[m]) m = l;
        if (r < a.length && b[r] < b[m]) m = r;
        if (m === n) break;
        [a[m], a[n]] = [a[n], a[m]];
        [b[m], b[n]] = [b[n], b[m]];
        n = m;
      }
    }
    return top;
  }
}

const gScore = new Float32Array(SIZE * SIZE);
const cameFrom = new Int32Array(SIZE * SIZE);
const visitStamp = new Uint32Array(SIZE * SIZE);
let stamp = 0;

/** A* over road cells. Returns the list of cell indices from start to goal, or null. */
export function findPath(world: World, start: number, goal: number): { path: number[]; cost: number } | null {
  if (world.road[start] === RoadType.None || world.road[goal] === RoadType.None) return null;
  stamp++;
  const gx = goal % SIZE;
  const gz = (goal / SIZE) | 0;
  const h = (i: number) => (Math.abs((i % SIZE) - gx) + Math.abs(((i / SIZE) | 0) - gz)) * 0.74;
  const open = new MinHeap();
  gScore[start] = 0;
  cameFrom[start] = -1;
  visitStamp[start] = stamp;
  open.push(start, h(start));
  while (open.size > 0) {
    const cur = open.pop();
    if (cur === goal) {
      const path: number[] = [];
      for (let c = cur; c !== -1; c = cameFrom[c]) path.push(c);
      path.reverse();
      return { path, cost: gScore[goal] };
    }
    const x = cur % SIZE;
    const z = (cur / SIZE) | 0;
    const g = gScore[cur];
    for (let d = 0; d < 4; d++) {
      const nx = x + (d === 1 ? 1 : d === 3 ? -1 : 0);
      const nz = z + (d === 2 ? 1 : d === 0 ? -1 : 0);
      if (nx < 0 || nz < 0 || nx >= SIZE || nz >= SIZE) continue;
      const n = nz * SIZE + nx;
      if (world.road[n] === RoadType.None || !canDrive(world, cur, n, d)) continue;
      const ng = g + cellCost(world, n);
      if (visitStamp[n] === stamp && ng >= gScore[n]) continue;
      visitStamp[n] = stamp;
      gScore[n] = ng;
      cameFrom[n] = cur;
      open.push(n, ng + h(n));
    }
  }
  return null;
}
