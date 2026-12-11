import { EventBus } from '../core/EventBus';
import { BlockId, BuildingKind, GrowKind, SIZE, Zone } from './constants';

export interface Building {
  id: number;
  kind: BuildingKind;
  x: number;
  z: number;
  w: number;
  d: number;
  /** Rotation in quarter turns, facing the access road. */
  rot: number;
  zone: Zone;
  level: number;
  variant: number;
  /** Residents (res) or jobs (com/ind/service). */
  capacity: number;
  occupants: number;
  /** Construction progress 0..1 (visual). */
  built: number;
  powered: boolean;
  watered: boolean;
  happiness: number;
  /** Months without power or water or road. */
  troubled: number;
  /** Placed panel block type (Plattenbau), if any. */
  blueprint?: BlockId;
  /** Architectural style chosen when it was built. */
  style?: BuildingStyle;
  workplace: number;
  commute: number[] | null;
  commuteCost: number;
}

export type BuildingStyle = 'neutral' | 'plan' | 'markt';

export interface FiveYearPlan {
  /** Month index the plan started. */
  start: number;
  months: number;
  targetProduction: number;
  production: number;
  targetHousing: number;
  housingStart: number;
}

export interface Stats {
  population: number;
  workers: number;
  jobsCom: number;
  jobsInd: number;
  employed: number;
  powerSupply: number;
  powerDemand: number;
  waterSupply: number;
  waterDemand: number;
  income: number;
  expenses: number;
  happiness: number;
  congestion: number;
  /** Share of residents in poor / rich households (market path). */
  poor: number;
  rich: number;
  /** Fraction of residents without a shop nearby (plan path). */
  shortage: number;
}

export class World {
  readonly size = SIZE;
  readonly events = new EventBus();

  terrain = new Uint8Array(SIZE * SIZE);
  road = new Uint8Array(SIZE * SIZE);
  zone = new Uint8Array(SIZE * SIZE);
  bld = new Int32Array(SIZE * SIZE).fill(-1);
  tree = new Uint8Array(SIZE * SIZE);
  power = new Uint8Array(SIZE * SIZE);
  water = new Uint8Array(SIZE * SIZE);
  landValue = new Float32Array(SIZE * SIZE);
  pollution = new Float32Array(SIZE * SIZE);
  /** Commuter trips per month on each road cell. */
  traffic = new Float32Array(SIZE * SIZE);
  /** Distance to nearest road (255 = far) and index of that road cell. */
  roadDist = new Uint8Array(SIZE * SIZE).fill(255);
  roadAccess = new Int32Array(SIZE * SIZE).fill(-1);

  buildings = new Map<number, Building>();
  nextId = 1;

  money = 0;
  loan = 0;
  taxes: Record<GrowKind, number> = { res: 9, com: 9, ind: 9 };
  day = 0;
  demand: Record<GrowKind, number> = { res: 0.6, com: 0.1, ind: 0.3 };
  stats: Stats = {
    population: 0,
    workers: 0,
    jobsCom: 0,
    jobsInd: 0,
    employed: 0,
    powerSupply: 0,
    powerDemand: 0,
    waterSupply: 0,
    waterDemand: 0,
    income: 0,
    expenses: 0,
    happiness: 0,
    congestion: 0,
    poor: 0,
    rich: 0,
    shortage: 0,
  };
  /** Effective city doctrine: -100 = Planwirtschaft … +100 = Markt. */
  doctrine = 0;
  doctrineTarget = 0;
  doctrineUnlocked = false;
  plan: FiveYearPlan | null = null;
  /** Months of happiness bonus (+) or penalty (-) from the last five-year plan. */
  planMood = 0;
  sandbox = false;
  /** Coverage grids for schools and shops (0/1). */
  education = new Uint8Array(SIZE * SIZE);
  shops = new Uint8Array(SIZE * SIZE);
  history: { pop: number; money: number }[] = [];
  seed = 1;
}
