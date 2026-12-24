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

/** Prefer the most recent known period. Do not invent biweekly or semi-monthly dates. */
export function defaultPeriod(choices: PayPeriodChoice[], today: string): PayPeriodChoice {
  const known = [...choices].sort((a, b) => b.period_end.localeCompare(a.period_end) || b.period_start.localeCompare(a.period_start));
  if (known[0]) return known[0];
  return { period_start: today, period_end: today, pay_date: null, source: "Custom range", status: "Open" };
}

export function periodLabel(p: Pick<PayPeriodChoice, "period_start" | "period_end" | "source">) {
  return `${p.period_start} to ${p.period_end}${p.source ? ` · ${p.source}` : ""}`;
}
