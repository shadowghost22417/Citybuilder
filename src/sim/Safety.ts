import { CRIME_MIN_POP, FIRE_MIN_POP, ZONE_INFO, Zone, idx, inBounds } from '../world/constants';
import type { Building, World } from '../world/World';
import { removeBuilding } from '../world/Actions';
import { avgLandValue } from '../zones/Growth';
import { marketFactorAt, planFactorAt, wealthOf } from './Doctrine';
import { splat } from './LandValue';

/** Police cuts crime to this share. */
export const POLICE_EFFECT = 0.3;
/** Daily chance of a fire per building (industry burns more often). */
export const FIRE_CHANCE = { res: 0.000025, com: 0.00003, ind: 0.0001 };
/** Fire stations cut the chance of a fire to this share. */
export const FIRE_PREVENTION = 0.3;
/** Days until the fire brigade has put a fire out / until an unprotected building has burnt down. */
export const FIRE_EXTINGUISH_DAYS = 2;
export const FIRE_BURN_DAYS = 6;
export const FIRE_SPREAD = 0.06;

const isZoned = (b: Building) => b.kind === 'res' || b.kind === 'com' || b.kind === 'ind';

/** Grows from 0 (village) to 1 (city): small towns have little crime. */
export function crimeScale(population: number): number {
  return Math.max(0, Math.min(1, (population - CRIME_MIN_POP) / 2000));
}

/** Monthly: crime per building from poverty, unemployment and missing police; builds the crime heat map. */
export function updateCrime(w: World): void {
  const s = w.stats;
  const scale = crimeScale(s.population);
  const unemployment = s.workers > 0 ? Math.max(0, 1 - s.employed / s.workers) : 0;
  w.crime.fill(0);
  let pop = 0;
  let crimeSum = 0;
  let policed = 0;
  let healed = 0;
  for (const b of w.buildings.values()) {
    if (!isZoned(b)) continue;
    const cell = idx(b.x, b.z);
    const lv = avgLandValue(w, b);
    const pf = planFactorAt(w, cell);
    const mf = marketFactorAt(w, cell);
    let risk = 0.04 + unemployment * 0.45 + Math.max(0, 0.5 - lv) * 0.3;
    if (b.kind === 'res') {
      const wealth = wealthOf(lv, b.level);
      if (wealth === 'arm') risk += 0.04 + 0.1 * mf; // inequality in market cities
      else if (wealth === 'reich') risk -= 0.03;
    }
    if (b.zone !== Zone.None && ZONE_INFO[b.zone as 1].high) risk += 0.03;
    risk *= 1 - 0.3 * pf; // tight state control in the planned city
    if (w.police[cell]) risk *= POLICE_EFFECT;
    risk = Math.max(0, Math.min(1, risk * scale));
    b.crime = (b.crime ?? 0) * 0.5 + risk * 0.5;
    if (b.crime > 0.01) splat(w.crime, b.x + b.w / 2, b.z + b.d / 2, 3 + b.w, b.crime * 0.35);
    if (b.kind === 'res') {
      pop += b.occupants;
      crimeSum += b.crime * b.occupants;
      if (w.police[cell]) policed += b.occupants;
      if (w.health[cell]) healed += b.occupants;
    }
  }
  for (let i = 0; i < w.crime.length; i++) if (w.crime[i] > 1) w.crime[i] = 1;
  s.crime = pop > 0 ? crimeSum / pop : 0;
  s.policeCover = pop > 0 ? policed / pop : 0;
  s.healthCover = pop > 0 ? healed / pop : 0;
}

/** Daily: fires start, the fire brigade puts them out, unprotected buildings burn down and fire spreads. */
export function updateFires(w: World, rand: () => number): void {
  const burnt: Building[] = [];
  const ignite: Building[] = [];
  let burning = 0;
  const canStart = w.fires && w.stats.population >= FIRE_MIN_POP;
  for (const b of w.buildings.values()) {
    if (!isZoned(b)) continue;
    const cell = idx(b.x, b.z);
    const covered = w.fireCover[cell] === 1;
    if (b.fire) {
      b.fire++;
      if (covered && b.fire > FIRE_EXTINGUISH_DAYS) {
        b.fire = 0;
        b.happiness = Math.max(0, b.happiness - 0.1);
        continue;
      }
      burning++;
      if (!covered && b.fire > FIRE_BURN_DAYS) burnt.push(b);
      else if (!covered && rand() < FIRE_SPREAD) {
        const n = neighbour(w, b, rand);
        if (n) ignite.push(n);
      }
      continue;
    }
    if (!canStart || b.built < 1 || b.occupants <= 0) continue;
    const p = FIRE_CHANCE[b.kind as 'res'] * (covered ? FIRE_PREVENTION : 1);
    if (rand() < p) {
      ignite.push(b);
      w.events.emit('notify', covered
        ? { text: '🚒 Feuer! Die Feuerwehr ist unterwegs.', kind: 'info' }
        : { text: '🔥 Feuer ohne Feuerwache in der Nähe – das Gebäude droht abzubrennen!', kind: 'warn' });
    }
  }
  for (const b of ignite) if (!b.fire) {
    b.fire = 1;
    burning++;
  }
  for (const b of burnt) {
    removeBuilding(w, b.id);
    burning--;
    w.stats.burnedDown++;
    w.events.emit('notify', { text: '🔥 Ein Gebäude ist abgebrannt. Feuerwachen schützen ihren Umkreis.', kind: 'warn' });
  }
  w.stats.burning = burning;
}

/** A random zoned building touching b (fire spreads to it). */
function neighbour(w: World, b: Building, rand: () => number): Building | null {
  const found: Building[] = [];
  for (let z = b.z - 1; z <= b.z + b.d; z++) {
    for (let x = b.x - 1; x <= b.x + b.w; x++) {
      if (!inBounds(x, z)) continue;
      const id = w.bld[idx(x, z)];
      if (id < 0 || id === b.id) continue;
      const n = w.buildings.get(id);
      if (n && isZoned(n) && !n.fire && !found.includes(n)) found.push(n);
    }
  }
  return found.length ? found[Math.floor(rand() * found.length)] : null;
}
