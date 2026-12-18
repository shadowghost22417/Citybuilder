import { SIZE, Terrain, idx, inBounds } from '../world/constants';
import type { District, World } from '../world/World';

export const MAX_DISTRICTS = 24;
export const TAX_DELTA_MAX = 3;

const NAMES = ['Altstadt', 'Neustadt', 'Mitte', 'Hafenviertel', 'Gartenstadt', 'Nordviertel', 'Südstadt', 'Oststadt', 'Weststadt', 'Parkviertel',
  'Am Fluss', 'Lindenhof', 'Rosenau', 'Feldmark', 'Hochfeld', 'Uferstadt', 'Talviertel', 'Kastanienhain', 'Wiesengrund', 'Eichenviertel',
  'Sonnenhang', 'Brückenviertel', 'Am Markt', 'Waldsiedlung'];
const COLORS = [0xe6194b, 0x3cb44b, 0x4363d8, 0xf58231, 0x911eb4, 0x42d4f4, 0xf032e6, 0xbfef45, 0xfabed4, 0x469990, 0xdcbeff, 0x9a6324,
  0xfffac8, 0x800000, 0xaaffc3, 0x808000, 0xffd8b1, 0x000075, 0xa9a9a9, 0xffe119, 0x00a6a6, 0xc46200, 0x7f5fff, 0x2ecc71];

export function districtById(w: World, id: number): District | undefined {
  return w.districts.find((d) => d.id === id);
}

/** Creates an empty district with a free name and colour. */
export function createDistrict(w: World): District | null {
  if (w.districts.length >= MAX_DISTRICTS) return null;
  const used = new Set(w.districts.map((d) => d.name));
  const usedColors = new Set(w.districts.map((d) => d.color));
  // Ids are stored in a Uint8 grid: reuse the smallest free id.
  let id = 1;
  while (w.districts.some((d) => d.id === id)) id++;
  const d: District = {
    id,
    name: NAMES.find((n) => !used.has(n)) ?? `Bezirk ${id}`,
    color: COLORS.find((c) => !usedColors.has(c)) ?? COLORS[id % COLORS.length],
    policy: { doctrine: 'stadt', highriseBan: false, carLimit: false, taxDelta: 0 },
  };
  w.districts.push(d);
  w.nextDistrictId = Math.max(w.nextDistrictId, id + 1);
  return d;
}

/** Paints land cells into a district (0 = remove from any district). Returns the number of changed cells. */
export function paintDistrict(w: World, cells: [number, number][], id: number): number {
  let n = 0;
  for (const [x, z] of cells) {
    if (!inBounds(x, z)) continue;
    const i = idx(x, z);
    if (id && w.terrain[i] === Terrain.Water) continue;
    if (w.district[i] === id) continue;
    w.district[i] = id;
    n++;
  }
  // A district that lost all its cells disappears.
  if (n > 0) {
    const alive = new Set<number>();
    for (let i = 0; i < w.district.length; i++) if (w.district[i]) alive.add(w.district[i]);
    w.districts = w.districts.filter((d) => alive.has(d.id));
    w.events.emit('districtsChanged');
    w.events.emit('overlayDataChanged');
  }
  return n;
}

export function removeDistrict(w: World, id: number): void {
  for (let i = 0; i < w.district.length; i++) if (w.district[i] === id) w.district[i] = 0;
  w.districts = w.districts.filter((d) => d.id !== id);
  w.events.emit('districtsChanged');
  w.events.emit('overlayDataChanged');
}

export interface DistrictStats {
  cells: number;
  population: number;
  jobs: number;
  happiness: number;
  crime: number;
  /** Centre of mass of the district's cells (for the map label). */
  cx: number;
  cz: number;
}

export function districtStats(w: World): Map<number, DistrictStats> {
  const out = new Map<number, DistrictStats>();
  for (const d of w.districts) out.set(d.id, { cells: 0, population: 0, jobs: 0, happiness: 0, crime: 0, cx: 0, cz: 0 });
  for (let i = 0; i < w.district.length; i++) {
    const s = out.get(w.district[i]);
    if (!s) continue;
    s.cells++;
    s.cx += (i % SIZE) + 0.5;
    s.cz += ((i / SIZE) | 0) + 0.5;
  }
  for (const b of w.buildings.values()) {
    const s = out.get(w.district[idx(b.x, b.z)]);
    if (!s) continue;
    if (b.kind === 'res') {
      s.population += b.occupants;
      s.happiness += b.happiness * b.occupants;
      s.crime += (b.crime ?? 0) * b.occupants;
    } else s.jobs += b.occupants;
  }
  for (const s of out.values()) {
    if (s.cells) {
      s.cx /= s.cells;
      s.cz /= s.cells;
    }
    if (s.population > 0) {
      s.happiness /= s.population;
      s.crime /= s.population;
    }
  }
  return out;
}
