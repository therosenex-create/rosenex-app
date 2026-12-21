import { test } from "node:test";
import assert from "node:assert/strict";
import { buildMonthSeries, snapshotTotal, taskProgress } from "./dashboard.ts";

test("snapshot totals come from real snapshot fields only", () => {
  assert.equal(snapshotTotal({ total: 96869.37 }), 96869.37);
  assert.equal(snapshotTotal({ totals: { Total: "829.46" } }), 829.46);
  assert.equal(snapshotTotal({ rows: [{ amount: 10 }, { amount: 2.5 }] }), 12.5);
  assert.equal(snapshotTotal({ note: "no figures" }), null);
  assert.equal(snapshotTotal(null), null);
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

test("task progress stays honest when a project has no tasks", () => {
  assert.deepEqual(taskProgress(0, 0), { pct: null, label: "No tasks yet" });
  assert.equal(taskProgress(2, 4).pct, 50);
});
