/** Pure helpers for the executive dashboard. Every figure is derived from loaded rows. */

const moneyLabel = (v: number) =>
  (v < 0 ? "-" : "") + "$" + Math.abs(v || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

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

function asRecord(v: unknown): Record<string, unknown> | null {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}

function numAt(root: unknown, path: string[]): number | null {
  let cur: unknown = root;
  for (const key of path) {
    const obj = asRecord(cur);
    if (!obj) return null;
    cur = obj[key];
  }
  return moneyNum(cur);
}

export type ArAging = {
  total: number | null;
  overdueInvoiceCount: number | null;
  overdueCustomerCount: number | null;
  totalOverdue: number | null;
  summaryCustomerCount: number | null;
  summaryOverdue: number | null;
  overdueStatus: "conflicting" | "unverified" | "agreed" | null;
};
export type ApAging = { total: number | null; overdueCount: number | null };
export type ProfitAndLoss = { netIncome: number | null };
export type BalanceSheet = {
  totalAssets: number | null;
  totalLiabilities: number | null;
  totalEquity: number | null;
  cash: number | null;
  workingCapital: number | null;
  accountsReceivable: number | null;
  accountsPayable: number | null;
};

/** Live QBO A/R aging snapshot. Detail and summary sections can disagree. */
export function parseArAging(snapshot: unknown): ArAging {
  const totalReceivables = numAt(snapshot, ["detail", "summary", "totalReceivables"])
    ?? numAt(snapshot, ["summary", "summary", "totalReceivables"]);
  const totalOverdue = numAt(snapshot, ["detail", "summary", "totalOverdue"]);
  const overdueInvoiceCount = numAt(snapshot, ["detail", "summary", "overdueInvoiceCount"])
    ?? numAt(snapshot, ["detail", "summary", "overdueTransactions"]);
  const overdueCustomerCount = numAt(snapshot, ["detail", "summary", "overdueCustomerCount"]);
  const summaryCustomerCount = numAt(snapshot, ["summary", "summary", "overdueCustomerCount"]);
  const summaryOverdue = numAt(snapshot, ["summary", "summary", "totalOverdue"]);
  const counts = [overdueInvoiceCount, overdueCustomerCount, summaryCustomerCount].filter((n) => n != null);
  const amounts = [totalOverdue, summaryOverdue].filter((n) => n != null);
  const countConflict = counts.length > 1 && counts.some((n) => n !== counts[0]);
  const amountConflict = amounts.length > 1 && amounts.some((n) => n !== amounts[0]);
  const overdueStatus = countConflict || amountConflict
    ? "conflicting"
    : counts.length || amounts.length
      ? (counts.length > 1 || amounts.length > 1 ? "agreed" : "unverified")
      : null;
  return {
    total: totalReceivables ?? totalOverdue ?? summaryOverdue,
    overdueInvoiceCount,
    overdueCustomerCount,
    totalOverdue: totalOverdue ?? summaryOverdue,
    summaryCustomerCount,
    summaryOverdue,
    overdueStatus,
  };
}

/** Live QBO A/P aging snapshot: snapshot.detail.summary.totalOwed */
export function parseApAging(snapshot: unknown): ApAging {
  return {
    total: numAt(snapshot, ["detail", "summary", "totalOwed"]),
    overdueCount: numAt(snapshot, ["detail", "summary", "overdueCount"]),
  };
}

/** Live QBO P&L snapshot: snapshot.report.netIncome */
export function parseProfitAndLoss(snapshot: unknown): ProfitAndLoss {
  return { netIncome: numAt(snapshot, ["report", "netIncome"]) };
}

/** Live QBO Balance Sheet snapshot fields used on the executive dashboard. */
export function parseBalanceSheet(snapshot: unknown): BalanceSheet {
  return {
    totalAssets: numAt(snapshot, ["report", "summary", "totalAssets"]),
    totalLiabilities: numAt(snapshot, ["report", "summary", "totalLiabilities"]),
    totalEquity: numAt(snapshot, ["report", "summary", "totalEquity"]),
    cash: numAt(snapshot, ["report", "summary", "assetBreakdown", "cash"]),
    workingCapital: numAt(snapshot, ["report", "summary", "ratios", "workingCapital"])
      ?? numAt(snapshot, ["report", "ratios", "workingCapital"]),
    accountsReceivable: numAt(snapshot, ["report", "summary", "assetBreakdown", "accountsReceivable"]),
    accountsPayable: numAt(snapshot, ["report", "summary", "liabilityBreakdown", "accountsPayable"]),
  };
}

const AR_BUCKETS = ["Current", "1-30", "31-60", "61-90", "91+"] as const;

/** Stored QuickBooks A/R aging buckets. Missing buckets stay null rather than zero. */
export function arAgingBuckets(snapshot: unknown) {
  const totals = asRecord(asRecord(asRecord(snapshot)?.summary)?.summary)?.bucketTotals;
  const row = asRecord(totals);
  if (!row) return null;
  return AR_BUCKETS.map((label) => ({ label, value: moneyNum(row[label]) }));
}

/** Stored A/R total and stored buckets can disagree. This reports that disagreement and does not reconcile it. */
export function arAgingInconsistency(total: number | null, buckets: { label: string; value: number | null }[] | null) {
  if (total == null || !buckets || buckets.some((b) => b.value == null)) return null;
  const bucketSum = buckets.reduce((sum, b) => sum + (b.value ?? 0), 0);
  const negative = buckets.filter((b) => (b.value ?? 0) < 0);
  if (Math.abs(bucketSum - total) < 0.005 && !negative.length) return null;
  return { total, bucketSum, negative };
}

export function arAgingConflictLabel(
  gap: { total: number; bucketSum: number; negative: { label: string; value: number | null }[] } | null,
  detailOverdue: number | null,
  currentBucket: number | null,
) {
  if (!gap && detailOverdue == null) return null;
  const parts = [];
  if (gap) {
    parts.push(`Open receivables are ${moneyLabel(gap.total)}. The stored buckets add to ${moneyLabel(gap.bucketSum)}`);
    if (gap.negative.length) parts.push(gap.negative.map((b) => `${b.label} is ${moneyLabel(Number(b.value))}`).join(", "));
  }
  if (detailOverdue != null && currentBucket != null && Math.abs(detailOverdue - currentBucket) > 0.005) {
    parts.push(`The snapshot detail treats ${moneyLabel(detailOverdue)} as overdue, while the aging buckets put ${moneyLabel(currentBucket)} in Current`);
  }
  if (!parts.length) return null;
  return `The stored A/R snapshot is internally inconsistent. ${parts.join(". ")}. These stored figures are shown as recorded. No reconciled total is calculated.`;
}

export function receivablesFromReports(arSnapshot: unknown, balanceSheetSnapshot: unknown) {
  const ar = parseArAging(arSnapshot);
  if (ar.total != null) {
    return {
      value: ar.total,
      source: "ar" as const,
      overdueInvoiceCount: ar.overdueStatus === "agreed" ? (ar.summaryCustomerCount ?? ar.overdueCustomerCount ?? ar.overdueInvoiceCount) : null,
      overdueStatus: ar.overdueStatus,
      totalOverdue: ar.overdueStatus === "agreed" ? ar.totalOverdue : null,
    };
  }
  const bs = parseBalanceSheet(balanceSheetSnapshot);
  if (bs.accountsReceivable != null) return { value: bs.accountsReceivable, source: "balance-sheet" as const, overdueInvoiceCount: null, overdueStatus: null, totalOverdue: null };
  return { value: null, source: null, overdueInvoiceCount: null, overdueStatus: null, totalOverdue: null };
}

export function receivablesOverdueHint(status: "conflicting" | "unverified" | "agreed" | null, count: number | null) {
  if (status === "conflicting") return "overdue count conflicting and unverified";
  if (status === "unverified") return "overdue count unverified";
  if (status === "agreed" && count != null) return `${count} overdue`;
  return null;
}

export function payablesFromReports(apSnapshot: unknown, balanceSheetSnapshot: unknown) {
  const ap = parseApAging(apSnapshot);
  if (ap.total != null) return { value: ap.total, source: "ap" as const, overdueCount: ap.overdueCount };
  const bs = parseBalanceSheet(balanceSheetSnapshot);
  if (bs.accountsPayable != null) return { value: bs.accountsPayable, source: "balance-sheet" as const, overdueCount: null };
  return { value: null, source: null, overdueCount: null };
}

/** @deprecated Prefer the typed QBO parsers. Kept for older snapshot shapes in tests. */
export function snapshotTotal(snapshot: unknown): number | null {
  const ar = parseArAging(snapshot).total;
  if (ar != null) return ar;
  const ap = parseApAging(snapshot).total;
  if (ap != null) return ap;
  const pl = parseProfitAndLoss(snapshot).netIncome;
  if (pl != null) return pl;
  const bs = parseBalanceSheet(snapshot);
  if (bs.totalAssets != null) return bs.totalAssets;
  return moneyNum(snapshot);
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

export type ReportStamp = {
  report_type: string;
  as_of: string | null;
  period_end: string | null;
  created_at: string;
};

function stampValue(v: string | null | undefined) {
  return v && v.trim() ? v : "";
}

/** Newest reporting date wins. A later as_of beats a later import timestamp. Null dates sort last. */
export function compareFinancialReports(a: ReportStamp, b: ReportStamp) {
  const asOf = stampValue(b.as_of).localeCompare(stampValue(a.as_of));
  if (asOf) return asOf;
  const period = stampValue(b.period_end).localeCompare(stampValue(a.period_end));
  if (period) return period;
  return stampValue(b.created_at).localeCompare(stampValue(a.created_at));
}

export function latestReport<T extends ReportStamp>(reports: T[], type: string) {
  return [...reports].filter((r) => r.report_type === type).sort(compareFinancialReports)[0] ?? null;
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

/** Snapshot age in Pacific days. Null when the report has no as-of or period end. */
export function snapshotAgeDays(stamp: { as_of?: string | null; period_end?: string | null } | null, now = new Date()) {
  const raw = stamp?.as_of || stamp?.period_end;
  if (!raw) return null;
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(now);
  return Math.round((Date.parse(today + "T00:00:00Z") - Date.parse(raw.slice(0, 10) + "T00:00:00Z")) / 864e5);
}

export function snapshotFreshness(stamp: { as_of?: string | null; period_end?: string | null } | null, now = new Date()) {
  const age = snapshotAgeDays(stamp, now);
  if (age == null) return { stale: false, label: "No snapshot date" };
  if (age > 3) return { stale: true, label: `Outdated snapshot · ${age} days old` };
  return { stale: false, label: age <= 0 ? "Snapshot is current" : `Snapshot · ${age} day${age === 1 ? "" : "s"} old` };
}

export function recordedMoney(values: Array<number | null | undefined>) {
  const entered = values.filter((v): v is number => v != null && Number.isFinite(v));
  if (!entered.length) return { value: null as number | null, label: "Not entered" };
  return { value: entered.reduce((t, v) => t + v, 0), label: null as string | null };
}
