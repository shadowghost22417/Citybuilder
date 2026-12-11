export const DAYS_PER_MONTH = 30;
export const MONTH_NAMES = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];
export const START_YEAR = 1960;

/** Real seconds per game day at speed 1. */
export const SECONDS_PER_DAY = 0.4;
export const SPEEDS = [0, 1, 2, 4] as const;

export function formatDate(day: number): string {
  const month = Math.floor(day / DAYS_PER_MONTH);
  const year = START_YEAR + Math.floor(month / 12);
  return `${(day % DAYS_PER_MONTH) + 1}. ${MONTH_NAMES[month % 12]} ${year}`;
}
