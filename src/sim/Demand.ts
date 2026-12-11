import type { World } from '../world/World';
import { marketFactor, planFactor } from './Doctrine';

const clamp = (v: number) => Math.max(-1, Math.min(1, v));

/** Residential / commercial / industrial demand in [-1, 1]. */
export function updateDemand(world: World): void {
  const s = world.stats;
  const pop = s.population;
  const workers = pop * 0.55;
  const jobs = s.jobsCom + s.jobsInd;
  const taxEffect = (k: 'res' | 'com' | 'ind') => (world.taxes[k] - 9) * 0.045;
  const happy = pop > 0 ? (s.happiness - 0.5) * 0.4 : 0.2;
  const r = 0.35 + (jobs * 1.15 - workers) / (workers * 0.3 + 60) + happy - taxEffect('res');
  const c = (pop * 0.22 - s.jobsCom) / (pop * 0.1 + 25) + (pop > 60 ? 0.1 : -0.3) - taxEffect('com');
  const i = 0.25 + (pop * 0.33 - s.jobsInd) / (pop * 0.1 + 25) - taxEffect('ind');
  // Plan: shops are state-run (Kaufhalle), industry is the priority. Market: commerce booms.
  const pf = planFactor(world);
  const mf = marketFactor(world);
  const cAdj = -0.45 * pf + 0.15 * mf;
  const iAdj = 0.25 * pf - 0.1 * mf;
  const smooth = (old: number, v: number) => old + (clamp(v) - old) * 0.35;
  world.demand.res = smooth(world.demand.res, r);
  world.demand.com = smooth(world.demand.com, c + cAdj);
  world.demand.ind = smooth(world.demand.ind, i + iAdj);
}
