import { GrowKind, SERVICE_INFO, ServiceKind } from '../world/constants';

/** Residents (res) or jobs (com/ind) per cell. */
const CAPACITY: Record<GrowKind, { low: number[]; high: number[] }> = {
  res: { low: [6, 9, 13], high: [36, 64, 110] },
  com: { low: [6, 10, 15], high: [30, 60, 100] },
  ind: { low: [14, 22, 32], high: [14, 22, 32] },
};

export function growCapacity(kind: GrowKind, high: boolean, level: number, cells: number): number {
  const t = CAPACITY[kind][high ? 'high' : 'low'];
  return t[Math.min(2, level - 1)] * cells;
}

export function serviceCapacity(kind: ServiceKind): number {
  return SERVICE_INFO[kind].jobs;
}

/** Land value needed to reach level 2 and 3. */
export const LEVEL_THRESHOLDS = [0, 0.42, 0.62];
