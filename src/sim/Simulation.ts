import { mulberry32 } from '../core/rng';
import { DAYS_PER_MONTH, SECONDS_PER_DAY } from '../core/Time';
import { idx } from '../world/constants';
import type { World } from '../world/World';
import { avgLandValue, growthTick, monthlyBuildingUpdate } from '../zones/Growth';
import { updateDemand } from './Demand';
import { applyMonthlyBudget } from './Economy';
import { updateLandValue } from './LandValue';
import { updateUtilities } from './Services';
import { assignCommutes, jobSector, updateTrafficFlow } from './Traffic';
import { updateFreight } from './Freight';
import { marketFactorAt, planFactorAt, policyAt, updateDoctrine, wealthOf } from './Doctrine';
import { updateCrime, updateFires } from './Safety';

const BUILD_DAYS = 6;

export class Simulation {
  speed = 1;
  private acc = 0;
  private rand: () => number;
  /** Separate stream so fires don't change the rest of the simulation's random sequence. */
  private fireRand: () => number;

  constructor(private world: World, seed = 42) {
    this.rand = mulberry32(seed);
    this.fireRand = mulberry32(seed ^ 0x5f3759df);
  }

  /** Advance by real seconds. */
  update(dt: number): void {
    if (this.speed === 0) return;
    this.acc += Math.min(dt, 0.25) * this.speed;
    while (this.acc >= SECONDS_PER_DAY) {
      this.acc -= SECONDS_PER_DAY;
      this.stepDay();
    }
  }

  stepDay(): void {
    const w = this.world;
    w.day++;
    for (const b of w.buildings.values()) if (b.built < 1) b.built = Math.min(1, b.built + 1 / BUILD_DAYS);
    updateUtilities(w);
    this.updateOccupancy(1 / DAYS_PER_MONTH);
    this.updateStats();
    updateDemand(w);
    growthTick(w, this.rand);
    assignCommutes(w, this.rand, 30);
    updateFires(w, this.fireRand);
    if (w.day % DAYS_PER_MONTH === 0) this.stepMonth();
  }

  stepMonth(): void {
    const w = this.world;
    updateLandValue(w);
    updateFreight(w);
    updateTrafficFlow(w, this.rand);
    updateDoctrine(w, this.industrialOutput());
    updateCrime(w);
    this.updateHappiness();
    monthlyBuildingUpdate(w, this.rand);
    applyMonthlyBudget(w);
    w.history.push({ pop: w.stats.population, money: Math.round(w.money) });
    if (w.history.length > 240) w.history.shift();
    const st = w.stats;
    if (st.powerDemand > st.powerSupply && st.powerSupply > 0) w.events.emit('notify', { text: '⚡ Stromknappheit! Baue ein weiteres Kraftwerk.', kind: 'warn' });
    if (st.waterDemand > st.waterSupply && st.waterSupply > 0) w.events.emit('notify', { text: '💧 Wasserknappheit! Baue eine weitere Wasserpumpe.', kind: 'warn' });
    const fr = w.freight;
    if (fr.supplied < 0.6 && w.stats.jobsCom > 60 && w.day % (DAYS_PER_MONTH * 3) === 0) {
      w.events.emit('notify', { text: '🚚 Geschäfte ohne Ware! Industrie bauen oder die Außenanbindung (Autobahn am linken Kartenrand) per Allee anschließen.', kind: 'warn' });
    }
    if (st.crime > 0.15 && st.policeCover < 0.6 && w.day % (DAYS_PER_MONTH * 4) === 0) {
      w.events.emit('notify', { text: '🚓 Die Kriminalität steigt! Polizeiwachen bauen (Ansicht 🚓 zeigt, wo).', kind: 'warn' });
    }
    if (w.money < 0) w.events.emit('notify', { text: 'Die Stadtkasse ist im Minus! Steuern erhöhen oder Kredit aufnehmen.', kind: 'warn' });
    w.events.emit('monthPassed');
    w.events.emit('overlayDataChanged');
  }

  private updateOccupancy(fraction: number): void {
    const w = this.world;
    const s = w.stats;
    const workers = s.population * 0.55;
    const jobs = s.jobsCom + s.jobsInd;
    const fill = jobs > 0 ? Math.min(1, workers / jobs) : 0;
    for (const b of w.buildings.values()) {
      if (b.built < 1) continue;
      let target = 0;
      const ok = b.powered && b.watered;
      if (b.kind === 'res') {
        // In a planned economy flats are allocated: people move in regardless of demand.
        const pull = w.demand.res > -0.2 || planFactorAt(w, idx(b.x, b.z)) >= 0.3 ? 1 : 0.85;
        target = b.capacity * (ok ? 1 : 0.35) * Math.min(1, 0.35 + b.happiness) * pull;
      } else if (jobSector(b)) {
        target = b.capacity * fill * (ok ? 1 : 0.3);
      } else {
        target = b.capacity;
      }
      const step = (target - b.occupants) * Math.min(1, fraction * 6);
      b.occupants = Math.max(0, Math.min(b.capacity, b.occupants + step));
    }
  }

  private updateStats(): void {
    const w = this.world;
    let pop = 0;
    let jobsCom = 0;
    let jobsInd = 0;
    let employed = 0;
    let happySum = 0;
    for (const b of w.buildings.values()) {
      if (b.kind === 'res') {
        pop += b.occupants;
        happySum += b.happiness * b.occupants;
        continue;
      }
      const sector = jobSector(b);
      if (sector === 'com') {
        jobsCom += b.built >= 1 ? b.capacity : 0;
        employed += b.occupants;
      } else if (sector === 'ind') {
        jobsInd += b.built >= 1 ? b.capacity : 0;
        employed += b.occupants;
      }
    }
    const s = w.stats;
    s.population = Math.round(pop);
    s.workers = Math.round(pop * 0.55);
    s.jobsCom = jobsCom;
    s.jobsInd = jobsInd;
    s.employed = Math.round(employed);
    s.happiness = pop > 0 ? happySum / pop : 0.6;
  }

  /** Monthly industrial output (workers in industry and Kombinate). */
  industrialOutput(): number {
    let out = 0;
    for (const b of this.world.buildings.values()) {
      if (jobSector(b) === 'ind') out += b.occupants * (b.kind === 'kombinat' ? 1.4 : 1);
    }
    return Math.round(out);
  }

  private updateHappiness(): void {
    const w = this.world;
    const s = w.stats;
    const unemployment = s.workers > 0 ? Math.max(0, 1 - s.employed / s.workers) : 0;
    let hasPalace = false;
    for (const b of w.buildings.values()) if (b.kind === 'kulturpalast' && b.built >= 1) hasPalace = true;
    let pop = 0;
    let poor = 0;
    let rich = 0;
    let short = 0;
    for (const b of w.buildings.values()) {
      if (b.kind !== 'res' && b.kind !== 'com' && b.kind !== 'ind') continue;
      const lv = avgLandValue(w, b);
      const cell = idx(b.x, b.z);
      const pol = w.pollution[cell];
      // Districts can run their own doctrine and taxes.
      const pf = planFactorAt(w, cell);
      const mf = marketFactorAt(w, cell);
      const taxDelta = policyAt(w, cell)?.taxDelta ?? 0;
      let h = 0.56 + lv * 0.4 - pol * 0.45;
      if (!b.powered) h -= 0.3;
      if (!b.watered) h -= 0.3;
      h -= (b.crime ?? 0) * (b.kind === 'res' ? 0.35 : 0.2);
      if (b.fire) h -= 0.15;
      if (b.kind === 'res') {
        // Plan: guaranteed jobs soften unemployment; market: it bites.
        h -= (w.taxes.res + taxDelta - 9) * 0.02 * (1 - pf);
        // Health care: hospitals nearby, and they soften the effect of pollution.
        if (w.health[cell]) h += 0.05 + pol * 0.15;
        else if (s.population > 1500) h -= 0.06;
        if (w.education[cell] & 2) h += 0.05;
        h -= unemployment * 0.4 * (1 - 0.7 * pf);
        if (b.commute) h -= Math.min(0.25, Math.max(0, b.commuteCost - 35) / 120);
        else if (b.occupants > 0) h -= 0.08;
        if (w.education[cell]) h += 0.07;
        const hasShop = w.shops[cell] === 1;
        if (!hasShop) {
          h -= 0.04 + 0.12 * pf; // Mangelwirtschaft: queues without a Kaufhalle.
          short += b.occupants;
        }
        // Mikrorayon bonus: school + shop + green space next door.
        if (b.blueprint && hasShop && w.education[cell] && lv > 0.35) h += 0.06;
        if (hasPalace) h += 0.05 * Math.max(pf, 0.3);
        h += w.planMood > 0 ? 0.08 : w.planMood < 0 ? -0.08 : 0;
        h += 0.04 * pf; // security of tenure in state housing
        const wealth = wealthOf(lv, b.level);
        if (wealth === 'arm') {
          poor += b.occupants;
          h -= 0.08 * mf; // inequality hits the poor in a market city
        } else if (wealth === 'reich') {
          rich += b.occupants;
          h += 0.06 * mf;
        }
        pop += b.occupants;
      } else {
        h -= (w.taxes[b.kind] + taxDelta - 9) * 0.015 * (1 - pf);
        // Empty shelves: shops without goods deliveries lose customers.
        if (b.kind === 'com' && (b.goods ?? 1) < 0.5) h -= 0.12;
      }
      b.happiness = Math.max(0, Math.min(1, b.happiness * 0.5 + h * 0.5));
    }
    s.poor = pop > 0 ? poor / pop : 0;
    s.rich = pop > 0 ? rich / pop : 0;
    s.shortage = pop > 0 ? short / pop : 0;
  }
}
