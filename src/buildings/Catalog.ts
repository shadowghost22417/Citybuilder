import { GrowKind, SERVICE_INFO, ServiceKind } from '../world/constants';

/** Residents (res) or jobs (com/ind) per cell. */
const CAPACITY: Record<GrowKind, { low: number[]; high: number[] }> = {
  res: { low: [6, 9, 13, 13], high: [36, 64, 110, 200] },
  com: { low: [6, 10, 15, 15], high: [30, 60, 100, 190] },
  ind: { low: [14, 22, 32, 32], high: [14, 22, 32, 32] },
};

export function growCapacity(kind: GrowKind, high: boolean, level: number, cells: number): number {
  const t = CAPACITY[kind][high ? 'high' : 'low'];
  return t[Math.min(3, level - 1)] * cells;
}

export function serviceCapacity(kind: ServiceKind): number {
  return SERVICE_INFO[kind].jobs;
}

/** Land value needed to reach level 2, 3 and 4 (skyscraper, market cities only). */
export const LEVEL_THRESHOLDS = [0, 0.42, 0.6, 0.7];

/** Top level a building can reach: skyscrapers need a market doctrine, high density and a 2×2 lot. */
export function maxLevel(high: boolean, cells: number, market: number): number {
  return high && cells >= 4 && market >= 0.3 ? 4 : 3;
}
