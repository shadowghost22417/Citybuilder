import { afterRoadChange } from '../world/Actions';
import type { Building, World } from '../world/World';

// The key stays the same across format versions; `v` inside says what the save contains.
const KEY = 'citybuilder.save.v1';

function toB64(arr: ArrayBufferView): string {
  const bytes = new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength);
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

function fromB64<T extends Uint8Array | Int32Array | Float32Array>(s: string, target: T): void {
  const bin = atob(s);
  const bytes = new Uint8Array(target.buffer, target.byteOffset, target.byteLength);
  for (let i = 0; i < bin.length && i < bytes.length; i++) bytes[i] = bin.charCodeAt(i);
}

export function serialize(world: World): string {
  const buildings = [...world.buildings.values()].map((b) => ({ ...b, commute: null, commuteBack: null }));
  return JSON.stringify({
    v: 3,
    seed: world.seed,
    terrain: toB64(world.terrain),
    road: toB64(world.road),
    zone: toB64(world.zone),
    tree: toB64(world.tree),
    traffic: toB64(world.traffic),
    landValue: toB64(world.landValue),
    buildings,
    nextId: world.nextId,
    money: world.money,
    loan: world.loan,
    taxes: world.taxes,
    day: world.day,
    demand: world.demand,
    history: world.history,
    doctrine: world.doctrine,
    doctrineTarget: world.doctrineTarget,
    doctrineUnlocked: world.doctrineUnlocked,
    plan: world.plan,
    planMood: world.planMood,
    sandbox: world.sandbox,
    oneway: toB64(world.oneway),
    tramTrack: toB64(world.tramTrack),
    metroTunnel: toB64(world.metroTunnel),
    lines: world.lines.map((l) => ({ ...l, riders: Math.round(l.riders) })),
    nextLineId: world.nextLineId,
    outside: world.outside,
    district: toB64(world.district),
    districts: world.districts,
    nextDistrictId: world.nextDistrictId,
    fires: world.fires,
  });
}

export function deserialize(world: World, json: string): void {
  const d = JSON.parse(json);
  world.seed = d.seed;
  fromB64(d.terrain, world.terrain);
  fromB64(d.road, world.road);
  fromB64(d.zone, world.zone);
  fromB64(d.tree, world.tree);
  fromB64(d.traffic, world.traffic);
  fromB64(d.landValue, world.landValue);
  world.bld.fill(-1);
  world.buildings.clear();
  for (const b of d.buildings as Building[]) {
    world.buildings.set(b.id, b);
    for (let dz = 0; dz < b.d; dz++) for (let dx = 0; dx < b.w; dx++) world.bld[(b.z + dz) * world.size + b.x + dx] = b.id;
  }
  world.nextId = d.nextId;
  world.money = d.money;
  world.loan = d.loan;
  world.taxes = d.taxes;
  world.day = d.day;
  world.demand = d.demand;
  world.history = d.history ?? [];
  world.doctrine = d.doctrine ?? 0;
  world.doctrineTarget = d.doctrineTarget ?? 0;
  world.doctrineUnlocked = d.doctrineUnlocked ?? false;
  world.plan = d.plan ?? null;
  world.planMood = d.planMood ?? 0;
  world.sandbox = d.sandbox ?? false;
  // Stage 3 (v2) fields; v1 saves start without them.
  world.oneway.fill(0);
  world.tramTrack.fill(0);
  world.metroTunnel.fill(0);
  if (d.oneway) fromB64(d.oneway, world.oneway);
  if (d.tramTrack) fromB64(d.tramTrack, world.tramTrack);
  if (d.metroTunnel) fromB64(d.metroTunnel, world.metroTunnel);
  world.lines = d.lines ?? [];
  world.nextLineId = d.nextLineId ?? 1;
  world.outside = d.outside ?? [];
  // Stage 4 (v3): districts and the fire switch.
  world.district.fill(0);
  if (d.district) fromB64(d.district, world.district);
  world.districts = d.districts ?? [];
  world.nextDistrictId = d.nextDistrictId ?? 1;
  world.fires = d.fires ?? true;
  afterRoadChange(world);
  world.events.emit('worldReset');
}

export function saveToStorage(world: World): void {
  localStorage.setItem(KEY, serialize(world));
}

export function hasSave(): boolean {
  return localStorage.getItem(KEY) !== null;
}

export function loadFromStorage(world: World): boolean {
  const s = localStorage.getItem(KEY);
  if (!s) return false;
  deserialize(world, s);
  return true;
}
