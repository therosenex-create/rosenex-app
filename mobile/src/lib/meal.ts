// Mirrors confirm_meal() in supabase/drafts/0007_crew_foundation.sql so the
// clock-out screen can explain the outcome before the employee taps.
// The database is the authority: it re-checks everything on save.

export type MealStatus =
  | 'Taken as scheduled'
  | 'Taken at another time'
  | 'Not taken'
  | 'Not required';

export const TZ = 'America/Los_Angeles';
export const MEAL_REQUIRED_AFTER_HOURS = 5;
export const MIN_MEAL_MINUTES = 30;

export type MealSettings = { start: string; minutes: number }; // start "HH:MM" Pacific
export const DEFAULT_MEAL: MealSettings = { start: '12:00', minutes: 30 };

const HOUR = 3_600_000;
const MIN = 60_000;

/** Pacific calendar date (YYYY-MM-DD) of an instant. */
export function pacificDate(t: Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(t);
}

/** Offset in minutes between Pacific wall time and UTC at instant t (e.g. -480 in winter). */
function pacificOffsetMinutes(t: Date): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: TZ, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).formatToParts(t);
  const n = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  const wall = Date.UTC(n('year'), n('month') - 1, n('day'), n('hour'), n('minute'), n('second'));
  return Math.round((wall - Math.floor(t.getTime() / 1000) * 1000) / MIN);
}

/** The instant of a Pacific wall-clock time ("HH:MM") on a Pacific date. */
export function pacificInstant(date: string, hhmm: string): Date {
  const [y, m, d] = date.split('-').map(Number);
  const [hh, mm] = hhmm.split(':').map(Number);
  const guess = Date.UTC(y, m - 1, d, hh, mm);
  let t = new Date(guess - pacificOffsetMinutes(new Date(guess)) * MIN);
  t = new Date(guess - pacificOffsetMinutes(t) * MIN); // settle across DST edges
  return t;
}

export function hoursBetween(a: Date, b: Date): number {
  return (b.getTime() - a.getTime()) / HOUR;
}

export function mealRequired(clockIn: Date, clockOut: Date): boolean {
  return hoursBetween(clockIn, clockOut) > MEAL_REQUIRED_AFTER_HOURS;
}

/** The default meal window on the shift's Pacific start date. */
export function defaultMealWindow(clockIn: Date, s: MealSettings = DEFAULT_MEAL): { start: Date; end: Date } {
  const start = pacificInstant(pacificDate(clockIn), s.start);
  return { start, end: new Date(start.getTime() + s.minutes * MIN) };
}

export function defaultFitsShift(clockIn: Date, clockOut: Date, s: MealSettings = DEFAULT_MEAL): boolean {
  const w = defaultMealWindow(clockIn, s);
  return w.start >= clockIn && w.end <= clockOut;
}

/** Why a one-hour meal premium is owed (Labor Code 226.7), or null. */
export function premiumReason(
  status: MealStatus, clockIn: Date, meal?: { start: Date; end: Date } | null,
): string | null {
  if (status === 'Not required') return null;
  if (status === 'Not taken') return 'Meal not taken';
  if (!meal) return null;
  if ((meal.end.getTime() - meal.start.getTime()) / MIN < MIN_MEAL_MINUTES) return 'Meal shorter than 30 minutes';
  if (meal.start.getTime() > clockIn.getTime() + MEAL_REQUIRED_AFTER_HOURS * HOUR) return 'Meal started after the 5th hour';
  return null;
}

/** Paid hours for a shift after the confirmed meal (unconfirmed meals are paid). */
export function paidHours(clockIn: Date, clockOut: Date, mealMinutes: number): number {
  return Math.max(0, hoursBetween(clockIn, clockOut) - mealMinutes / 60);
}

export function formatTime(t: Date): string {
  return new Intl.DateTimeFormat('en-US', { timeZone: TZ, hour: 'numeric', minute: '2-digit' }).format(t);
}

/** Start of the Pacific work week (Monday 00:00) containing t. */
export function pacificWeekStart(t: Date): Date {
  const today = pacificDate(t);
  const [y, m, d] = today.split('-').map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0 = Sunday
  const back = (dow + 6) % 7;
  const monday = new Date(Date.UTC(y, m - 1, d - back)).toISOString().slice(0, 10);
  return pacificInstant(monday, '00:00');
}
