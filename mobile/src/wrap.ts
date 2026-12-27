// The year wrap: a copy of wrapYear() in src/lib/wrap.ts (test/wrap.test.ts keeps them the same).

/** The first day of December the wrap is up. It goes away when the year ends. */
const WRAP_FROM = 25;

/** The year being wrapped on this day (the student's own date), or null outside the last week of December. */
export function wrapYear(today: string) {
  const [y, m, d] = today.split("-").map(Number);
  return m === 12 && d >= WRAP_FROM ? y : null;
}
