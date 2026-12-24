/** Pay-period choices. Frequency is not hardcoded: use stored periods, QuickBooks batch dates, or a custom range. */

export type PayPeriodChoice = {
  period_start: string;
  period_end: string;
  pay_date: string | null;
  source: string;
  status: string;
};

export function isIsoDate(s: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(s);
}

export function customPeriod(from: string, to: string): PayPeriodChoice | null {
  if (!isIsoDate(from) || !isIsoDate(to) || to < from) return null;
  return { period_start: from, period_end: to, pay_date: null, source: "Custom range", status: "Open" };
}

const newest = (rows: PayPeriodChoice[]) =>
  [...rows].sort((a, b) => b.period_end.localeCompare(a.period_end) || b.period_start.localeCompare(a.period_start))[0];

/** Prefer the period that contains today, otherwise the newest period that has punches. */
export function defaultPeriod(choices: PayPeriodChoice[], today: string, punchDays: string[] = []): PayPeriodChoice {
  const current = newest(choices.filter((c) => c.period_start <= today && today <= c.period_end));
  if (current) return current;
  const withPunches = newest(choices.filter((c) => punchDays.some((d) => d >= c.period_start && d <= c.period_end)));
  if (withPunches) return withPunches;
  return { period_start: today, period_end: today, pay_date: null, source: "Custom range", status: "Open" };
}

export function periodLabel(p: Pick<PayPeriodChoice, "period_start" | "period_end" | "source">) {
  return `${p.period_start} to ${p.period_end}${p.source ? ` · ${p.source}` : ""}`;
}
