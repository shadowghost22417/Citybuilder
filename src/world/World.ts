import type { TransitLine } from '../sim/Transit';
import { emptyFreightStats, type FreightRoute, type FreightStats } from '../sim/Freight';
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
  /** Way home when one-way streets make it differ from the reversed commute. */
  commuteBack?: number[] | null;
  /** Commerce: share of the goods it needs that arrived last month (0–1). */
  goods?: number;
  /** Share of this building's commuters using public transport, and the lines they ride. */
  transitShare?: number;
  transitLines?: number[];
  /** Share commuting by car (set by the mode choice). */
  carShare?: number;
  commuteCost: number;
  /** Crime level 0–1 (monthly, residential/commercial/industrial). */
  crime?: number;
  /** Days this building has been burning (0/undefined = no fire). */
  fire?: number;
}

export type DistrictDoctrine = 'stadt' | 'plan' | 'markt';

export interface DistrictPolicy {
  /** Own doctrine (needs the city doctrine to be unlocked) or follow the city. */
  doctrine: DistrictDoctrine;
  /** No towers: buildings stop at level 2, no tall panel blocks. */
  highriseBan: boolean;
  /** Fewer cars: residents get no parking, half the car share. */
  carLimit: boolean;
  /** Tax difference in percentage points (-3 … +3). */
  taxDelta: number;
}

export interface District {
  id: number;
  name: string;
  color: number;
  policy: DistrictPolicy;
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
  /** Average crime of residents (0–1) and residents covered by police / hospitals. */
  crime: number;
  policeCover: number;
  healthCover: number;
  /** Buildings on fire right now and burnt down in total. */
  burning: number;
  burnedDown: number;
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
  /** Truck trips per month on each road cell (from the freight model). */
  freightTraffic = new Float32Array(SIZE * SIZE);
  freightRoutes: FreightRoute[] = [];
  freight: FreightStats = emptyFreightStats();
  /** Public transport. */
  lines: TransitLine[] = [];
  nextLineId = 1;
  tramTrack = new Uint8Array(SIZE * SIZE);
  metroTunnel = new Uint8Array(SIZE * SIZE);
  /** Road cells at the map edge that lead to the outside world (highway). */
  outside: number[] = [];
  /** One-way streets: 0 = both ways, 1–4 = allowed direction N/E/S/W (DIRS index + 1). */
  oneway = new Uint8Array(SIZE * SIZE);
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
    crime: 0,
    policeCover: 0,
    healthCover: 0,
    burning: 0,
    burnedDown: 0,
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
  /** Service coverage (0/1): police, fire brigade, hospitals. `education` bit 1 = school, bit 2 = university. */
  police = new Uint8Array(SIZE * SIZE);
  fireCover = new Uint8Array(SIZE * SIZE);
  health = new Uint8Array(SIZE * SIZE);
  /** Crime heat map 0–1. */
  crime = new Float32Array(SIZE * SIZE);
  /** Fires can be switched off in the menu. */
  fires = true;
  /** District id per cell (0 = none) and the districts with their rules. */
  district = new Uint8Array(SIZE * SIZE);
  districts: District[] = [];
  nextDistrictId = 1;
  history: { pop: number; money: number }[] = [];
  seed = 1;
}
