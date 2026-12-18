import { ROAD_INFO, RoadType, SERVICE_INFO, ServiceKind } from '../world/constants';
import { avgLandValue } from '../zones/Growth';
import { WEALTH_TAX, marketFactor, marketFactorAt, planFactorAt, policyAt, wealthOf } from './Doctrine';
import { idx } from '../world/constants';
import { jobSector } from './Traffic';
import { tradeBalance } from './Freight';
import { transitBudget } from './Transit';
import type { World } from '../world/World';

export const LOAN_STEP = 25000;
export const LOAN_MAX = 150000;
export const LOAN_RATE = 0.006;

export interface Budget {
  incomeRes: number;
  incomeCom: number;
  incomeInd: number;
  /** Planned economy: state revenue from production and rents. */
  incomeState: number;
  /** Market economy: stock exchange fees. */
  incomeFinance: number;
  roads: number;
  services: number;
  interest: number;
  /** Trade over the outside connection: exports minus imports. */
  trade: number;
  /** Public transport: fares and vehicle/track upkeep. */
  fares: number;
  transit: number;
}

export function computeBudget(world: World): Budget {
  const s = world.stats;
  const customers = s.jobsCom > 0 ? Math.max(0.3, Math.min(1.2, s.population / (s.jobsCom * 3.5))) : 1;
  const mf = marketFactor(world);
  // Taxes shrink as the state takes over; markets add a premium. Districts can have their own doctrine and tax rate.
  let incomeRes = 0;
  let incomeCom = 0;
  let incomeInd = 0;
  let incomeState = 0;
  let services = 0;
  let finance = 0;
  for (const b of world.buildings.values()) {
    const cell = idx(b.x, b.z);
    const bpf = planFactorAt(world, cell);
    const bmf = marketFactorAt(world, cell);
    const taxScale = (1 - 0.7 * bpf) * (1 + 0.25 * bmf);
    const delta = policyAt(world, cell)?.taxDelta ?? 0;
    if (b.kind === 'res') {
      const base = b.occupants * WEALTH_TAX[wealthOf(avgLandValue(world, b), b.level)];
      incomeRes += base * (Math.max(0, world.taxes.res + delta) / 100) * 4.5 * taxScale;
      incomeState += bpf * b.occupants * 0.35;
    } else if (b.kind === 'com') incomeCom += b.occupants * (Math.max(0, world.taxes.com + delta) / 100) * 6 * customers * taxScale;
    else if (b.kind === 'ind') {
      incomeInd += b.occupants * (Math.max(0, world.taxes.ind + delta) / 100) * 5 * taxScale;
      incomeState += bpf * b.occupants * 0.75;
    } else {
      services += SERVICE_INFO[b.kind as ServiceKind].upkeep;
      if (jobSector(b) === 'ind') {
        incomeInd += b.occupants * (Math.max(0, world.taxes.ind + delta) / 100) * 5 * taxScale;
        incomeState += bpf * b.occupants * 0.75;
      }
      if (b.kind === 'boerse' && b.built >= 1) finance += 1500;
    }
  }
  if (finance > 0) finance += world.stats.jobsCom * 0.4 * mf;
  let roads = 0;
  for (let i = 0; i < world.road.length; i++) {
    const t = world.road[i] as RoadType;
    if (t !== RoadType.None) roads += ROAD_INFO[t].upkeep;
  }
  const tb = transitBudget(world);
  return {
    incomeRes,
    incomeCom,
    incomeInd,
    incomeState,
    incomeFinance: finance,
    roads,
    services,
    interest: world.loan * LOAN_RATE,
    trade: tradeBalance(world).exports - tradeBalance(world).imports,
    fares: tb.fares,
    transit: tb.upkeep,
  };
}

export function applyMonthlyBudget(world: World): Budget {
  const b = computeBudget(world);
  const income = b.incomeRes + b.incomeCom + b.incomeInd + b.incomeState + b.incomeFinance + Math.max(0, b.trade) + b.fares;
  const expenses = b.roads + b.services + b.interest + Math.max(0, -b.trade) + b.transit;
  world.money += income - expenses;
  world.stats.income = income;
  world.stats.expenses = expenses;
  return b;
}

export function takeLoan(world: World): boolean {
  if (world.loan + LOAN_STEP > LOAN_MAX) return false;
  world.loan += LOAN_STEP;
  world.money += LOAN_STEP;
  return true;
}

export function repayLoan(world: World): boolean {
  if (world.loan <= 0 || world.money < LOAN_STEP) return false;
  const amount = Math.min(LOAN_STEP, world.loan);
  world.loan -= amount;
  world.money -= amount;
  return true;
}
