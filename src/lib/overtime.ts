/** California daily/weekly overtime hours. Mirrors public.week_hours(), including the 7th day. */

export type HourSplit = { regular: number; overtime: number; double: number };

const round2 = (n: number) => Math.round(n * 100) / 100;

export function otSplit(perDay: number[]): HourSplit {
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

export function periodOtSplit(days: { date: string; hours: number }[]): HourSplit {
  const byWeek = new Map<string, number[]>();
  for (const row of days) {
    const [y, m, d] = row.date.split("-").map(Number);
    const utc = new Date(Date.UTC(y, m - 1, d));
    const dow = (utc.getUTCDay() + 6) % 7;
    utc.setUTCDate(utc.getUTCDate() - dow);
    const monday = utc.toISOString().slice(0, 10);
    const week = byWeek.get(monday) ?? [0, 0, 0, 0, 0, 0, 0];
    week[dow] += row.hours;
    byWeek.set(monday, week);
  }
  return [...byWeek.values()].reduce(
    (acc, week) => {
      const split = otSplit(week);
      return { regular: round2(acc.regular + split.regular), overtime: round2(acc.overtime + split.overtime), double: round2(acc.double + split.double) };
    },
    { regular: 0, overtime: 0, double: 0 },
  );
}
