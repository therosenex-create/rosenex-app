import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildMonthSeries, parseApAging, parseArAging, parseBalanceSheet, parseProfitAndLoss,
  arAgingBuckets, arAgingConflictLabel, arAgingInconsistency, latestReport, payablesFromReports, receivablesFromReports, receivablesOverdueHint, recordedMoney, snapshotFreshness, taskProgress,
} from "./dashboard.ts";

const arAging = {
  detail: { summary: { totalOverdue: 94869.37, overdueInvoiceCount: 4 } },
};
const apAging = {
  detail: { summary: { totalOwed: 829.46, overdueCount: 2 } },
};
const profitAndLoss = {
  report: { netIncome: 178391.76 },
};
const balanceSheet = {
  report: {
    summary: {
      totalAssets: 412000.12,
      totalLiabilities: 98000.5,
      totalEquity: 313999.62,
      assetBreakdown: { cash: 54000.25, accountsReceivable: 94869.37 },
      liabilityBreakdown: { accountsPayable: 829.46 },
    },
    ratios: { workingCapital: 120000.4 },
  },
};
const liveBalanceSheet = {
  report: {
    summary: {
      totalAssets: 107364.39,
      totalLiabilities: 79969.61,
      totalEquity: 27394.78,
      assetBreakdown: { cash: 8332.13, accountsReceivable: 94869.37 },
      liabilityBreakdown: { accountsPayable: 829.46 },
      ratios: { workingCapital: 59307.75 },
    },
  },
};

test("QBO A/R aging snapshot reads detail.summary.totalOverdue", () => {
  assert.equal(parseArAging(arAging).total, 94869.37);
  assert.equal(parseArAging(arAging).overdueInvoiceCount, 4);
  assert.equal(parseArAging(arAging).overdueStatus, "unverified");
  assert.equal(receivablesFromReports(arAging, balanceSheet).value, 94869.37);
  assert.equal(receivablesFromReports(arAging, balanceSheet).source, "ar");
  assert.equal(receivablesFromReports(arAging, balanceSheet).overdueInvoiceCount, null);
});

test("A/R falls back to the balance sheet receivable, never a guessed invoice sum", () => {
  assert.equal(receivablesFromReports({ detail: { summary: {} } }, balanceSheet).value, 94869.37);
  assert.equal(receivablesFromReports({ detail: { summary: {} } }, balanceSheet).source, "balance-sheet");
  assert.equal(receivablesFromReports({ note: "no figures" }, { note: "no figures" }).value, null);
});

test("QBO A/P aging snapshot reads detail.summary.totalOwed", () => {
  assert.deepEqual(parseApAging(apAging), { total: 829.46, overdueCount: 2 });
  assert.equal(payablesFromReports(apAging, balanceSheet).value, 829.46);
  assert.equal(payablesFromReports({ detail: {} }, balanceSheet).value, 829.46);
});

test("QBO P&L and balance sheet snapshots read the live report paths", () => {
  assert.equal(parseProfitAndLoss(profitAndLoss).netIncome, 178391.76);
  assert.deepEqual(parseBalanceSheet(balanceSheet), {
    totalAssets: 412000.12,
    totalLiabilities: 98000.5,
    totalEquity: 313999.62,
    cash: 54000.25,
    workingCapital: 120000.4,
    accountsReceivable: 94869.37,
    accountsPayable: 829.46,
  });
});

test("month series uses recorded ledger and payment rows", () => {
  const series = buildMonthSeries(
    [
      { txn_type: "Invoice", txn_date: "2026-11-04", amount: 100 },
      { txn_type: "Expense", txn_date: "2026-12-02", amount: 40 },
    ],
    [{ direction: "In", paid_on: "2026-12-10", amount: 25 }],
    3,
    new Date("2026-12-21T18:00:00Z"),
  );
  assert.equal(series.length, 3);
  assert.equal(series[1].revenue, 100);
  assert.equal(series[2].expenses, 40);
  assert.equal(series[2].cashIn, 25);
});

test("latest financial report prefers a newer as_of over a newer created_at", () => {
  const picked = latestReport([
    { report_type: "P&L", as_of: "2025-12-31", period_end: "2025-12-31", created_at: "2026-12-20T18:00:01Z" },
    { report_type: "P&L", as_of: "2026-12-20", period_end: "2026-12-20", created_at: "2026-12-20T18:00:00Z" },
    { report_type: "Balance Sheet", as_of: "2025-12-31", period_end: "2025-12-31", created_at: "2026-12-20T18:00:01Z" },
    { report_type: "Balance Sheet", as_of: "2026-12-20", period_end: "2026-12-20", created_at: "2026-12-20T18:00:00Z" },
  ], "P&L");
  assert.equal(picked?.as_of, "2026-12-20");
  assert.equal(latestReport([
    { report_type: "Balance Sheet", as_of: "2025-12-31", period_end: "2025-12-31", created_at: "2026-12-20T18:00:01Z" },
    { report_type: "Balance Sheet", as_of: "2026-12-20", period_end: "2026-12-20", created_at: "2026-12-20T18:00:00Z" },
  ], "Balance Sheet")?.as_of, "2026-12-20");
});

test("A/R overdue count stays unverified when QuickBooks sections conflict", () => {
  const live = {
    detail: { summary: { totalReceivables: 94869.37, totalOverdue: 94869.37, overdueInvoiceCount: 4 } },
    summary: { summary: { overdueCustomerCount: 0, totalOverdue: -2000 } },
  };
  assert.equal(parseArAging(live).total, 94869.37);
  assert.equal(parseArAging(live).overdueStatus, "conflicting");
  assert.equal(receivablesFromReports(live, balanceSheet).value, 94869.37);
  assert.equal(receivablesFromReports(live, balanceSheet).overdueInvoiceCount, null);
  assert.equal(receivablesOverdueHint("conflicting", null), "overdue count conflicting and unverified");
});

test("working capital reads the verified QuickBooks summary path", () => {
  assert.equal(parseBalanceSheet(liveBalanceSheet).workingCapital, 59307.75);
  assert.equal(parseBalanceSheet(balanceSheet).workingCapital, 120000.4);
});

test("missing contract amounts stay not entered rather than zero", () => {
  assert.deepEqual(recordedMoney([null, undefined]), { value: null, label: "Not entered" });
  assert.equal(recordedMoney([100, 50]).value, 150);
});

test("snapshots older than three days are flagged", () => {
  assert.equal(snapshotFreshness({ as_of: "2026-12-20" }, new Date("2026-12-26T18:00:00Z")).stale, true);
  assert.equal(snapshotFreshness({ as_of: "2026-12-25" }, new Date("2026-12-26T18:00:00Z")).stale, false);
});

test("an inconsistent stored A/R snapshot is reported without a reconciled total", () => {
  const buckets = [
    { label: "Current", value: 96869.37 },
    { label: "1-30", value: 0 },
    { label: "31-60", value: -2000 },
    { label: "61-90", value: 0 },
    { label: "91+", value: 0 },
  ];
  const gap = arAgingInconsistency(94869.37, buckets);
  assert.ok(gap);
  assert.equal(gap?.total, 94869.37);
  assert.equal(gap?.bucketSum, 94869.37);
  assert.equal(gap?.negative[0]?.label, "31-60");
  assert.equal(arAgingInconsistency(10, [{ label: "Current", value: 10 }]), null);
  const label = arAgingConflictLabel(gap, 94869.37, 96869.37);
  assert.match(label ?? "", /\$94,869\.37/);
  assert.match(label ?? "", /\$96,869\.37/);
  assert.match(label ?? "", /-\$2,000\.00/);
  assert.match(label ?? "", /overdue/);
  assert.match(label ?? "", /Current/);
  assert.match(label ?? "", /No reconciled total/);
  assert.doesNotMatch(label ?? "", /94869\.37/);
});

test("A/R aging buckets read the stored snapshot and stay empty when absent", () => {
  assert.equal(arAgingBuckets({}), null);
  assert.deepEqual(arAgingBuckets({ summary: { summary: { bucketTotals: { Current: 10, "1-30": 0, "31-60": -2, "61-90": 0, "91+": 0 } } } }), [
    { label: "Current", value: 10 },
    { label: "1-30", value: 0 },
    { label: "31-60", value: -2 },
    { label: "61-90", value: 0 },
    { label: "91+", value: 0 },
  ]);
});

test("task progress stays honest when a project has no tasks", () => {
  assert.deepEqual(taskProgress(0, 0), { pct: null, label: "No tasks yet" });
  assert.equal(taskProgress(2, 4).pct, 50);
});
