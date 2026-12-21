/** Pure helpers for the executive dashboard. Every figure is derived from loaded rows. */

export const REVENUE_TYPES = ["Invoice", "Sales Receipt"] as const;
export const EXPENSE_TYPES = ["Expense", "Check", "Bill Payment", "Payroll Check", "Tax Payment", "Credit Card Payment"] as const;
export const OPEN_CASES = ["Open", "Notice received", "Response filed", "Hearing"] as const;

export type MonthPoint = {
  key: string;
  label: string;
  revenue: number;
  expenses: number;
  cashIn: number;
  cashOut: number;
};

export type NamedCount = { key: string; label: string; count: number; value: number };

const moneyNum = (v: unknown) => {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && v.trim()) {
    const n = Number(v.replace(/[$,\s]/g, ""));
    return Number.isFinite(n) ? n : null;
  }
  return null;
};

/** Read a total from a financial_reports snapshot without inventing a figure. */
export function snapshotTotal(snapshot: unknown): number | null {
  if (snapshot == null) return null;
  const direct = moneyNum(snapshot);
  if (direct != null) return direct;
  if (Array.isArray(snapshot)) {
    let sum = 0;
    let found = false;
    for (const row of snapshot) {
      const n = snapshotTotal(row);
      if (n != null) {
        sum += n;
        found = true;
      }
    }
    return found ? sum : null;
  }
  if (typeof snapshot !== "object") return null;
  const obj = snapshot as Record<string, unknown>;
  const preferred = [
    "total", "Total", "TOTAL", "grand_total", "Grand Total", "total_ar", "ar_total",
    "total_ap", "ap_total", "amount", "Amount", "balance", "Balance", "net", "net_income",
    "Net Income", "Net income",
  ];
  for (const key of preferred) {
    if (key in obj) {
      const n = moneyNum(obj[key]);
      if (n != null) return n;
    }
  }
  for (const nest of ["totals", "Totals", "summary", "Summary"]) {
    if (obj[nest] != null) {
      const n = snapshotTotal(obj[nest]);
      if (n != null) return n;
    }
  }
  for (const list of ["rows", "lines", "items", "customers", "vendors", "accounts"]) {
    if (Array.isArray(obj[list])) {
      const n = snapshotTotal(obj[list]);
      if (n != null) return n;
    }
  }
  return null;
}

export function monthKey(isoDate: string) {
  return isoDate.slice(0, 7);
}

export function monthLabel(key: string) {
  const [y, m] = key.split("-").map(Number);
  return new Date(y, (m || 1) - 1, 1).toLocaleDateString("en-US", { month: "short", year: "2-digit" });
}

export function addMonths(key: string, delta: number) {
  const [y, m] = key.split("-").map(Number);
  const d = new Date(y, (m || 1) - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export function currentMonthKey(now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit" })
    .format(now)
    .slice(0, 7);
}

export function buildMonthSeries(
  txns: { txn_type: string; txn_date: string; amount: number }[],
  payments: { direction: string; paid_on: string; amount: number }[],
  months: number | "ytd" | "all",
  now = new Date(),
): MonthPoint[] {
  const end = currentMonthKey(now);
  const keys = new Set<string>();
  txns.forEach((t) => t.txn_date && keys.add(monthKey(t.txn_date)));
  payments.forEach((p) => p.paid_on && keys.add(monthKey(p.paid_on)));
  let start = end;
  if (months === "all") {
    start = [...keys].sort()[0] ?? end;
  } else if (months === "ytd") {
    start = `${end.slice(0, 4)}-01`;
  } else {
    start = addMonths(end, -(months - 1));
  }
  const series: MonthPoint[] = [];
  for (let key = start; key <= end; key = addMonths(key, 1)) {
    series.push({ key, label: monthLabel(key), revenue: 0, expenses: 0, cashIn: 0, cashOut: 0 });
    if (series.length > 60) break;
  }
  const byKey = new Map(series.map((p) => [p.key, p]));
  for (const t of txns) {
    const point = byKey.get(monthKey(t.txn_date));
    if (!point) continue;
    const amount = Math.abs(Number(t.amount) || 0);
    if ((REVENUE_TYPES as readonly string[]).includes(t.txn_type)) point.revenue += amount;
    if ((EXPENSE_TYPES as readonly string[]).includes(t.txn_type)) point.expenses += amount;
  }
  for (const p of payments) {
    const point = byKey.get(monthKey(p.paid_on));
    if (!point) continue;
    const amount = Math.abs(Number(p.amount) || 0);
    if (p.direction === "In") point.cashIn += amount;
    else point.cashOut += amount;
  }
  return series;
}

export function groupCountValue<T>(
  rows: T[],
  keyOf: (row: T) => string,
  valueOf: (row: T) => number = () => 0,
): NamedCount[] {
  const map = new Map<string, NamedCount>();
  for (const row of rows) {
    const key = keyOf(row) || "Unspecified";
    const cur = map.get(key) ?? { key, label: key, count: 0, value: 0 };
    cur.count += 1;
    cur.value += valueOf(row);
    map.set(key, cur);
  }
  return [...map.values()].sort((a, b) => b.count - a.count || b.value - a.value);
}

export function sparkFromMonths(points: MonthPoint[], field: keyof Pick<MonthPoint, "revenue" | "expenses" | "cashIn" | "cashOut">) {
  return points.map((p) => p[field]);
}

export function hoursByDay<T extends { clock_in: string }>(
  entries: T[],
  days: string[],
  worked: (e: T, now: number) => number,
  dayKey: (iso: string) => string,
  now: number,
) {
  const map = new Map(days.map((d) => [d, 0]));
  for (const e of entries) {
    const key = dayKey(e.clock_in);
    if (!map.has(key)) continue;
    map.set(key, (map.get(key) ?? 0) + worked(e, now) / 36e5);
  }
  return days.map((d) => ({ key: d, label: d.slice(5), hours: map.get(d) ?? 0 }));
}

export function greetingForHour(hour: number) {
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

export function pacificHour(now = new Date()) {
  return Number(new Intl.DateTimeFormat("en-US", { hour: "numeric", hourCycle: "h23", timeZone: "America/Los_Angeles" }).format(now));
}

export function pacificLongDate(now = new Date()) {
  return now.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric", timeZone: "America/Los_Angeles" });
}

export function taskProgress(done: number, total: number) {
  if (!total) return { pct: null as number | null, label: "No tasks yet" };
  return { pct: Math.round((done / total) * 100), label: `${done} of ${total} tasks complete` };
}
