// Mirrors week_hours() in supabase/migrations/0007_crew_foundation.sql.
// The database is the authority when a timesheet is submitted. This is the
// same California split, including the 7th consecutive day, for the phone
// to explain the week before that submit.

export type HourSplit = { regular: number; overtime: number; double: number };

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * perDay is paid hours Monday through Sunday. A day with no work is 0.
 * The 7th-day rule applies only when all seven days have hours: Sunday's
 * first 8 hours are overtime and the rest is double time.
 */
export function californiaWeek(perDay: number[]): HourSplit {
  const hours = perDay.map((h) => Math.max(0, h));
  const worked = hours.filter((h) => h > 0).length;
  let reg = 0;
  let ot = 0;
  let dt = 0;
  hours.forEach((h, i) => {
    const seventh = worked === 7 && i === 6;
    if (seventh) {
      ot += Math.min(h, 8);
      dt += Math.max(h - 8, 0);
    } else {
      reg += Math.min(h, 8);
      ot += Math.max(Math.min(h, 12) - 8, 0);
      dt += Math.max(h - 12, 0);
    }
  });
  return { regular: round2(Math.min(reg, 40)), overtime: round2(ot + Math.max(reg - 40, 0)), double: round2(dt) };
}
