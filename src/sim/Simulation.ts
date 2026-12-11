import { mulberry32 } from '../core/rng';
import { DAYS_PER_MONTH, SECONDS_PER_DAY } from '../core/Time';
import { idx } from '../world/constants';
import type { World } from '../world/World';
import { avgLandValue, growthTick, monthlyBuildingUpdate } from '../zones/Growth';
import { updateDemand } from './Demand';
import { applyMonthlyBudget } from './Economy';
import { updateLandValue } from './LandValue';
import { updateUtilities } from './Services';
import { assignCommutes, updateTrafficFlow } from './Traffic';

const BUILD_DAYS = 6;

export class Simulation {
  speed = 1;
  private acc = 0;
  private rand: () => number;

  constructor(private world: World, seed = 42) {
    this.rand = mulberry32(seed);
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
    if (w.day % DAYS_PER_MONTH === 0) this.stepMonth();
  }

  stepMonth(): void {
    const w = this.world;
    updateLandValue(w);
    updateTrafficFlow(w, this.rand);
    this.updateHappiness();
    monthlyBuildingUpdate(w, this.rand);
    applyMonthlyBudget(w);
    w.history.push({ pop: w.stats.population, money: Math.round(w.money) });
    if (w.history.length > 240) w.history.shift();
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
        const pull = w.demand.res > -0.2 ? 1 : 0.85;
        target = b.capacity * (ok ? 1 : 0.35) * Math.min(1, 0.35 + b.happiness) * pull;
      } else if (b.kind === 'com' || b.kind === 'ind') {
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
      } else if (b.kind === 'com') {
        jobsCom += b.built >= 1 ? b.capacity : 0;
        employed += b.occupants;
      } else if (b.kind === 'ind') {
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

  private updateHappiness(): void {
    const w = this.world;
    const s = w.stats;
    const unemployment = s.workers > 0 ? Math.max(0, 1 - s.employed / s.workers) : 0;
    for (const b of w.buildings.values()) {
      if (b.kind === 'power' || b.kind === 'water' || b.kind === 'park') continue;
      const lv = avgLandValue(w, b);
      const pol = w.pollution[idx(b.x, b.z)];
      let h = 0.5 + lv * 0.4 - pol * 0.45;
      if (!b.powered) h -= 0.3;
      if (!b.watered) h -= 0.3;
      if (b.kind === 'res') {
        h -= (w.taxes.res - 9) * 0.02;
        h -= unemployment * 0.4;
        if (b.commute) h -= Math.min(0.25, Math.max(0, b.commuteCost - 25) / 120);
        else if (b.occupants > 0) h -= 0.08;
      } else {
        h -= (w.taxes[b.kind] - 9) * 0.015;
      }
      b.happiness = Math.max(0, Math.min(1, b.happiness * 0.5 + h * 0.5));
    }
  }
}
