import { RoadType, SERVICE_INFO, SIZE, idx } from '../world/constants';
import { DIRS } from '../roads/Roads';
import type { Building, World } from '../world/World';

/** Recomputes power/water coverage and which buildings get supplied (capacity-limited). */
export function updateUtilities(world: World): void {
  world.power.fill(0);
  world.water.fill(0);
  let powerSupply = 0;
  let waterSupply = 0;
  const plants: Building[] = [];
  for (const b of world.buildings.values()) {
    if (b.kind !== 'power' && b.kind !== 'water') continue;
    if (b.built < 1) continue;
    plants.push(b);
    const info = SERVICE_INFO[b.kind];
    if (b.kind === 'power') powerSupply += info.supply;
    else waterSupply += info.supply;
    const grid = b.kind === 'power' ? world.power : world.water;
    const cx = b.x + b.w / 2;
    const cz = b.z + b.d / 2;
    const r = info.radius;
    for (let z = Math.max(0, Math.floor(cz - r)); z < Math.min(SIZE, Math.ceil(cz + r)); z++) {
      for (let x = Math.max(0, Math.floor(cx - r)); x < Math.min(SIZE, Math.ceil(cx + r)); x++) {
        if ((x + 0.5 - cx) ** 2 + (z + 0.5 - cz) ** 2 <= r * r) grid[idx(x, z)] = 1;
      }
    }
    // Plants feed into any road touching them (3 cells around the footprint).
    for (let z = Math.max(0, b.z - 3); z < Math.min(SIZE, b.z + b.d + 3); z++) {
      for (let x = Math.max(0, b.x - 3); x < Math.min(SIZE, b.x + b.w + 3); x++) {
        if (world.road[idx(x, z)] !== RoadType.None) grid[idx(x, z)] = 2;
      }
    }
  }
  spreadAlongRoads(world, world.power);
  spreadAlongRoads(world, world.water);
  // Supply buildings in id order (older first) until capacity is used up.
  let powerLeft = powerSupply;
  let waterLeft = waterSupply;
  let powerDemand = 0;
  let waterDemand = 0;
  for (const b of world.buildings.values()) {
    if (b.kind === 'power' || b.kind === 'water' || b.kind === 'park' || b.kind === 'bigpark') {
      b.powered = b.watered = true;
      continue;
    }
    const need = Math.max(2, b.capacity * 0.5);
    const cell = idx(b.x, b.z);
    powerDemand += need;
    waterDemand += need;
    b.powered = world.power[cell] === 1 && powerLeft >= need;
    if (b.powered) powerLeft -= need;
    b.watered = world.water[cell] === 1 && waterLeft >= need;
    if (b.watered) waterLeft -= need;
  }
  world.stats.powerSupply = powerSupply;
  world.stats.waterSupply = waterSupply;
  world.stats.powerDemand = powerDemand;
  world.stats.waterDemand = waterDemand;
}

/** Power lines and water pipes run under roads: covered roads carry supply through the whole network. */
function spreadAlongRoads(world: World, grid: Uint8Array): void {
  const queue: number[] = [];
  for (let i = 0; i < grid.length; i++) {
    if (grid[i] && world.road[i] !== RoadType.None) {
      grid[i] = 2;
      queue.push(i);
    }
  }
  while (queue.length > 0) {
    const i = queue.pop()!;
    const x = i % SIZE;
    const z = (i / SIZE) | 0;
    for (const [dx, dz] of DIRS) {
      const nx = x + dx;
      const nz = z + dz;
      if (nx < 0 || nz < 0 || nx >= SIZE || nz >= SIZE) continue;
      const j = idx(nx, nz);
      if (world.road[j] === RoadType.None || grid[j] === 2) continue;
      grid[j] = 2;
      queue.push(j);
    }
  }
  // Every cell served by a supplied road gets the utility.
  for (let i = 0; i < grid.length; i++) {
    if (grid[i] === 2) continue; // keep supplied roads marked until every cell is done
    const a = world.roadAccess[i];
    if (a >= 0 && grid[a] === 2) grid[i] = 1;
  }
  for (let i = 0; i < grid.length; i++) if (grid[i]) grid[i] = 1;
}
