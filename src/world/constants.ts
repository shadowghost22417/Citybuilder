export const SIZE = 128;

export enum Terrain {
  Land = 0,
  Water = 1,
}

export enum RoadType {
  None = 0,
  Street = 1,
  Avenue = 2,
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
export type ServiceKind = 'power' | 'water' | 'park';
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
};

export const SERVICE_INFO: Record<ServiceKind, { name: string; w: number; d: number; cost: number; upkeep: number; radius: number; supply: number; jobs: number }> = {
  power: { name: 'Kohlekraftwerk', w: 3, d: 3, cost: 9000, upkeep: 320, radius: 22, supply: 4000, jobs: 40 },
  water: { name: 'Wasserpumpe', w: 2, d: 2, cost: 3500, upkeep: 160, radius: 20, supply: 3500, jobs: 10 },
  park: { name: 'Park', w: 1, d: 1, cost: 250, upkeep: 12, radius: 6, supply: 0, jobs: 0 },
};

/** Max Manhattan distance from a road for a zoned cell to be usable. */
export const ZONE_DEPTH = 3;

export const BULLDOZE_COST = 5;
export const START_MONEY = 70000;

export const idx = (x: number, z: number) => z * SIZE + x;
export const inBounds = (x: number, z: number) => x >= 0 && z >= 0 && x < SIZE && z < SIZE;
