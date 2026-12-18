export const SIZE = 128;

export enum Terrain {
  Land = 0,
  Water = 1,
}

export enum RoadType {
  None = 0,
  Street = 1,
  Avenue = 2,
  /** Fast, no zone access; connects only to avenues (on-ramps). */
  Highway = 3,
}

export enum Zone {
  None = 0,
  ResLow = 1,
  ResHigh = 2,
  ComLow = 3,
  ComHigh = 4,
  Ind = 5,
}

export type GrowKind = 'res' | 'com' | 'ind';
export type ServiceKind =
  | 'power' | 'water' | 'park' | 'school' | 'store' | 'kombinat' | 'kulturpalast' | 'boerse' | 'bigpark'
  | 'police' | 'fire' | 'hospital' | 'university';
export type BuildingKind = GrowKind | ServiceKind;

export const ZONE_INFO: Record<Exclude<Zone, Zone.None>, { kind: GrowKind; high: boolean; name: string; color: number }> = {
  [Zone.ResLow]: { kind: 'res', high: false, name: 'Wohnen (niedrig)', color: 0x5cc85c },
  [Zone.ResHigh]: { kind: 'res', high: true, name: 'Wohnen (hoch)', color: 0x2e9a3c },
  [Zone.ComLow]: { kind: 'com', high: false, name: 'Gewerbe (niedrig)', color: 0x4f8ff0 },
  [Zone.ComHigh]: { kind: 'com', high: true, name: 'Gewerbe (hoch)', color: 0x2a5cc8 },
  [Zone.Ind]: { kind: 'ind', high: false, name: 'Industrie', color: 0xe0b23a },
};

export const ROAD_INFO: Record<Exclude<RoadType, RoadType.None>, { name: string; cost: number; upkeep: number; capacity: number; speed: number }> = {
  [RoadType.Street]: { name: 'Straße (2 Spuren)', cost: 20, upkeep: 0.6, capacity: 140, speed: 1 },
  [RoadType.Avenue]: { name: 'Allee (4 Spuren)', cost: 50, upkeep: 1.5, capacity: 380, speed: 1.35 },
  [RoadType.Highway]: { name: 'Autobahn', cost: 120, upkeep: 3, capacity: 900, speed: 2.2 },
};

export const HIGHWAY_UNLOCK_POP = 2000;
/** One-way streets carry more: all lanes run in one direction. */
export const ONEWAY_CAPACITY = 1.5;
export const ONEWAY_COST = 5;

/** Highways only join avenues (on-ramps), never small streets. */
export function roadsConnect(a: RoadType, b: RoadType): boolean {
  if (a === RoadType.None || b === RoadType.None) return false;
  if (a === RoadType.Highway) return b !== RoadType.Street;
  if (b === RoadType.Highway) return a !== RoadType.Street;
  return true;
}

/** Which city doctrine a building needs ('plan' ≤ -30, 'markt' ≥ +30). */
export type DoctrineReq = 'plan' | 'markt' | undefined;

export interface ServiceInfo {
  name: string;
  w: number;
  d: number;
  cost: number;
  upkeep: number;
  radius: number;
  supply: number;
  jobs: number;
  /** Jobs count as commercial or industrial work places. */
  sector?: 'com' | 'ind';
  doctrine?: DoctrineReq;
  /** Land value bonus in `radius`. */
  landValue?: number;
  /** Pollution strength and radius. */
  pollution?: [number, number];
  description: string;
}

export const SERVICE_INFO: Record<ServiceKind, ServiceInfo> = {
  power: { name: 'Kohlekraftwerk', w: 3, d: 3, cost: 9000, upkeep: 320, radius: 22, supply: 4000, jobs: 40, pollution: [1, 11], description: 'Strom für ca. 4.000 Einwohner/Arbeitsplätze.' },
  water: { name: 'Wasserpumpe', w: 2, d: 2, cost: 3500, upkeep: 160, radius: 20, supply: 3500, jobs: 10, description: 'Muss am Wasser stehen.' },
  park: { name: 'Park', w: 1, d: 1, cost: 250, upkeep: 12, radius: 6, supply: 0, jobs: 0, landValue: 0.22, description: 'Erhöht den Landwert in der Umgebung.' },
  school: { name: 'Schule', w: 2, d: 2, cost: 4500, upkeep: 180, radius: 14, supply: 0, jobs: 30, sector: 'com', landValue: 0.08, description: 'Bildung: Bewohner im Umkreis sind zufriedener.' },
  store: { name: 'Kaufhalle', w: 2, d: 2, cost: 3000, upkeep: 60, radius: 10, supply: 0, jobs: 40, sector: 'com', description: 'Nahversorgung: verhindert Mangelwirtschaft im Umkreis.' },
  kombinat: { name: 'Kombinat', w: 4, d: 4, cost: 22000, upkeep: 250, radius: 0, supply: 0, jobs: 480, sector: 'ind', doctrine: 'plan', pollution: [1.2, 14], description: 'Riesiger Industriebetrieb – Motor des Fünfjahresplans.' },
  kulturpalast: { name: 'Kulturpalast', w: 3, d: 3, cost: 30000, upkeep: 400, radius: 18, supply: 0, jobs: 60, sector: 'com', doctrine: 'plan', landValue: 0.25, description: 'Wahrzeichen der Planstadt. Macht die ganze Stadt zufriedener.' },
  boerse: { name: 'Börse', w: 3, d: 2, cost: 40000, upkeep: 300, radius: 16, supply: 0, jobs: 120, sector: 'com', doctrine: 'markt', landValue: 0.3, description: 'Wahrzeichen der Metropole. Bringt Finanzeinnahmen und Landwert.' },
  police: { name: 'Polizeiwache', w: 2, d: 2, cost: 5000, upkeep: 210, radius: 16, supply: 0, jobs: 35, sector: 'com', description: 'Senkt die Kriminalität im Umkreis stark.' },
  fire: { name: 'Feuerwache', w: 2, d: 2, cost: 5000, upkeep: 200, radius: 16, supply: 0, jobs: 30, sector: 'com', description: 'Löscht Brände im Umkreis, bevor Gebäude abbrennen.' },
  hospital: { name: 'Krankenhaus', w: 3, d: 3, cost: 12000, upkeep: 380, radius: 22, supply: 0, jobs: 120, sector: 'com', landValue: 0.05, description: 'Gesundheit: Bewohner im Umkreis sind zufriedener, Abgase schaden weniger.' },
  university: { name: 'Universität', w: 4, d: 3, cost: 25000, upkeep: 450, radius: 28, supply: 0, jobs: 150, sector: 'com', landValue: 0.14, description: 'Hochschule: Landwert und Zufriedenheit in großem Umkreis.' },
  bigpark: { name: 'Stadtpark', w: 3, d: 3, cost: 6000, upkeep: 90, radius: 13, supply: 0, jobs: 5, doctrine: 'markt', landValue: 0.32, description: 'Großer zentraler Park – lässt Luxusviertel entstehen.' },
};

export type BlockId = 'p5' | 'p9' | 'p16' | 'riegel';

export interface BlockInfo {
  name: string;
  /** Length along the street (footprint is len×1, or 2×2 for point towers). */
  w: number;
  d: number;
  floors: number;
  capacity: number;
  cost: number;
  doctrine?: DoctrineReq;
  description: string;
}

/** Placeable prefabricated panel blocks (Plattenbauten). */
export const BLOCK_INFO: Record<BlockId, BlockInfo> = {
  p5: { name: '5-Geschosser', w: 3, d: 1, floors: 5, capacity: 110, cost: 2400, description: 'Klassischer Plattenbau ohne Aufzug.' },
  p9: { name: '9-Geschosser', w: 4, d: 1, floors: 9, capacity: 240, cost: 4200, description: 'Typenserie mit Aufzug.' },
  p16: { name: 'Punkthochhaus', w: 2, d: 2, floors: 16, capacity: 300, cost: 5500, doctrine: 'plan', description: '16 Etagen auf kleiner Fläche.' },
  riegel: { name: 'Wohnriegel', w: 8, d: 1, floors: 12, capacity: 620, cost: 9000, doctrine: 'plan', description: 'Langer Riegel – Wohnraum für die Massen.' },
};

/** Population needed for a university. */
export const UNIVERSITY_UNLOCK_POP = 2500;
/** Below these populations there is no noticeable crime / no fires. */
export const CRIME_MIN_POP = 400;
export const FIRE_MIN_POP = 300;

/** Population needed before the city doctrine can be chosen. */
export const DOCTRINE_UNLOCK_POP = 1000;

/** Max Manhattan distance from a road for a zoned cell to be usable. */
export const ZONE_DEPTH = 3;

export const BULLDOZE_COST = 5;
export const START_MONEY = 70000;

export const idx = (x: number, z: number) => z * SIZE + x;
export const inBounds = (x: number, z: number) => x >= 0 && z >= 0 && x < SIZE && z < SIZE;
