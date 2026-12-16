import { DOCTRINE_UNLOCK_POP, DoctrineReq } from '../world/constants';
import type { World } from '../world/World';
import { DAYS_PER_MONTH } from '../core/Time';

/** 0..1 how strongly the city follows the planned economy. */
export const planFactor = (w: World) => Math.max(0, -w.doctrine / 100);
/** 0..1 how strongly the city follows the market. */
export const marketFactor = (w: World) => Math.max(0, w.doctrine / 100);

export function meetsDoctrine(w: World, req: DoctrineReq): boolean {
  if (!req) return true;
  if (w.sandbox) return true;
  return req === 'plan' ? w.doctrine <= -30 : w.doctrine >= 30;
}

export function doctrineLabel(v: number): string {
  if (v <= -70) return 'Planwirtschaft';
  if (v <= -30) return 'Sozialistisch';
  if (v < 30) return 'Gemischt';
  if (v < 70) return 'Marktwirtschaft';
  return 'Freier Markt';
}

export const monthIndex = (w: World) => Math.floor(w.day / DAYS_PER_MONTH);

/** Monthly: unlock, move doctrine toward target, run the five-year plan. */
export function updateDoctrine(w: World, industrialOutput: number): void {
  if (!w.doctrineUnlocked && (w.stats.population >= DOCTRINE_UNLOCK_POP || w.sandbox)) {
    w.doctrineUnlocked = true;
    w.events.emit('notify', { text: '🏛️ Stadtdoktrin freigeschaltet! Wähle zwischen Plan und Markt (Menü „Doktrin“).', kind: 'good' });
  }
  if (!w.doctrineUnlocked) return;
  // Society changes gradually: 10 points per month.
  const diff = w.doctrineTarget - w.doctrine;
  w.doctrine += Math.sign(diff) * Math.min(10, Math.abs(diff));
  if (w.planMood > 0) w.planMood--;
  else if (w.planMood < 0) w.planMood++;

  const pf = planFactor(w);
  if (pf >= 0.3 && !w.plan) {
    const housing = w.stats.population;
    w.plan = {
      start: monthIndex(w),
      months: 60,
      targetProduction: Math.round(Math.max(3000, industrialOutput * 60 * 1.25 + 4000)),
      production: 0,
      targetHousing: Math.round(Math.max(1500, housing * 0.35 + 800)),
      housingStart: housing,
    };
    w.events.emit('notify', { text: '📜 Neuer Fünfjahresplan beschlossen! Ziele im Menü „Doktrin“.', kind: 'good' });
  } else if (pf < 0.3 && w.plan) {
    w.plan = null;
    w.events.emit('notify', { text: 'Der Fünfjahresplan wurde aufgegeben.', kind: 'warn' });
  }
  const plan = w.plan;
  if (!plan) return;
  plan.production += industrialOutput;
  if (monthIndex(w) - plan.start >= plan.months) {
    const housingDone = w.stats.population - plan.housingStart;
    const ok = plan.production >= plan.targetProduction && housingDone >= plan.targetHousing;
    if (ok) {
      const reward = 40000;
      w.money += reward;
      w.planMood = 24;
      w.events.emit('notify', { text: `🎉 Fünfjahresplan übererfüllt! +${reward.toLocaleString('de-DE')} € und zufriedene Bürger.`, kind: 'good' });
    } else {
      w.planMood = -18;
      w.events.emit('notify', { text: 'Fünfjahresplan verfehlt – die Stimmung sinkt.', kind: 'warn' });
    }
    w.plan = null;
  }
}

export type Wealth = 'arm' | 'mittel' | 'reich';

/** Household wealth of a residential building from land value and level. */
export function wealthOf(landValue: number, level: number): Wealth {
  const v = landValue + (level - 1) * 0.12;
  if (v < 0.3) return 'arm';
  if (v < 0.62) return 'mittel';
  return 'reich';
}

export const WEALTH_TAX: Record<Wealth, number> = { arm: 0.7, mittel: 1, reich: 1.8 };
export const WEALTH_NAME: Record<Wealth, string> = { arm: 'Arbeiterhaushalte', mittel: 'Mittelschicht', reich: 'Wohlhabend' };
