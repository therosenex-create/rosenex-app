/** Web meal helpers. The database confirm_meal() / clock_out_shift() is the authority. */

export type MealStatus = "Taken as scheduled" | "Taken at another time" | "Not taken" | "Not required";

export const MEAL_REQUIRED_AFTER_HOURS = 5;
export const DEFAULT_MEAL_START = "12:00";
export const DEFAULT_MEAL_MINUTES = 30;

export function hoursBetween(clockIn: string | Date, clockOut: string | Date) {
  return (new Date(clockOut).getTime() - new Date(clockIn).getTime()) / 3_600_000;
}

export function mealRequired(clockIn: string | Date, clockOut: string | Date = new Date()) {
  return hoursBetween(clockIn, clockOut) > MEAL_REQUIRED_AFTER_HOURS;
}

export function pacificDate(t: Date = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit" }).format(t);
}

function pacificOffsetMinutes(t: Date) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Los_Angeles", hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit",
  }).formatToParts(t);
  const n = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  const wall = Date.UTC(n("year"), n("month") - 1, n("day"), n("hour"), n("minute"), n("second"));
  return Math.round((wall - Math.floor(t.getTime() / 1000) * 1000) / 60_000);
}

export function pacificInstant(date: string, hhmm: string) {
  const [y, m, d] = date.split("-").map(Number);
  const [hh, mm] = hhmm.split(":").map(Number);
  const guess = Date.UTC(y, m - 1, d, hh, mm);
  let t = new Date(guess - pacificOffsetMinutes(new Date(guess)) * 60_000);
  t = new Date(guess - pacificOffsetMinutes(t) * 60_000);
  return t;
}

export function defaultMealWindow(clockIn: string | Date) {
  const start = pacificInstant(pacificDate(new Date(clockIn)), DEFAULT_MEAL_START);
  return { start, end: new Date(start.getTime() + DEFAULT_MEAL_MINUTES * 60_000) };
}

export function defaultFitsShift(clockIn: string | Date, clockOut: string | Date = new Date()) {
  const w = defaultMealWindow(clockIn);
  return w.start >= new Date(clockIn) && w.end <= new Date(clockOut);
}

export function suggestedMealStatus(clockIn: string | Date, now: Date = new Date()): MealStatus | null {
  if (!mealRequired(clockIn, now)) return "Not required";
  if (defaultFitsShift(clockIn, now)) return "Taken as scheduled";
  return null;
}
