export type Entry = {
  id: string; user_id: string; job_id: string | null; job_name: string | null; clock_in: string; clock_out: string | null;
  break_minutes: number; break_started: string | null; note: string | null; in_lat: number | null; in_lng: number | null;
};

/** Worked milliseconds, net of breaks. Open shifts count up to `now`. */
export function workedMs(e: Entry, now = Date.now()) {
  const end = e.clock_out ? new Date(e.clock_out).getTime() : now;
  const onBreak = e.break_started && !e.clock_out ? now - new Date(e.break_started).getTime() : 0;
  return Math.max(0, end - new Date(e.clock_in).getTime() - e.break_minutes * 60000 - onBreak);
}

/** Pacific-time date key YYYY-MM-DD. */
export const dayKey = (iso: string | number | Date) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));

/** Start (Monday 00:00 Pacific, approximated in UTC) of the week containing `d`, minus `weeksBack` weeks. */
export function weekStart(weeksBack = 0, d = new Date()) {
  const key = dayKey(d);
  const [y, m, day] = key.split("-").map(Number);
  const local = new Date(Date.UTC(y, m - 1, day));
  const dow = (local.getUTCDay() + 6) % 7; // Monday = 0
  local.setUTCDate(local.getUTCDate() - dow - weeksBack * 7);
  // 08:00 UTC ≈ midnight Pacific (PST); a one-hour DST offset at the edge is acceptable for weekly summaries.
  return new Date(local.getTime() + 8 * 3600e3);
}

export const weekDays = (start: Date) =>
  Array.from({ length: 7 }, (_, i) => dayKey(new Date(start.getTime() + i * 864e5 + 3600e3)));

/** Convert a "YYYY-MM-DDTHH:mm" wall-clock time in Pacific time to an ISO string. */
export function pacificToIso(v: string) {
  if (!v) return null;
  const guess = new Date(v + ":00Z");
  const wall = new Date(new Date(guess).toLocaleString("en-US", { timeZone: "America/Los_Angeles" }) + " UTC");
  return new Date(guess.getTime() + (guess.getTime() - wall.getTime())).toISOString();
}
/** ISO -> "YYYY-MM-DDTHH:mm" in Pacific time, for datetime-local inputs. */
export function isoToPacificInput(iso: string | null) {
  if (!iso) return "";
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}

/** Current time for server components (request time). */
export const serverNow = () => Date.now();
