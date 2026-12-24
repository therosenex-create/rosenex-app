import { test } from "node:test";
import assert from "node:assert/strict";
import { otSplit, periodOtSplit } from "./overtime.ts";
import { unpaidMinutes, workedMs, type Entry } from "./time.ts";
import { defaultPeriod, customPeriod } from "./payPeriods.ts";
import { mealRequired, suggestedMealStatus } from "./meal.ts";
import { buildXlsx } from "./xlsx.ts";

test("confirmed meal minutes are deducted from paid hours", () => {
  const entry: Entry = {
    id: "1", user_id: "u", job_id: null, job_name: null,
    clock_in: "2026-12-01T15:00:00.000Z", clock_out: "2026-12-01T23:30:00.000Z",
    break_minutes: 0, break_started: null, note: null, in_lat: null, in_lng: null, meal_minutes: 30,
  };
  assert.equal(unpaidMinutes(entry), 30);
  assert.equal(workedMs(entry) / 36e5, 8);
});

test("unconfirmed meals are not deducted", () => {
  const entry: Entry = {
    id: "1", user_id: "u", job_id: null, job_name: null,
    clock_in: "2026-12-01T15:00:00.000Z", clock_out: "2026-12-01T23:30:00.000Z",
    break_minutes: 0, break_started: null, note: null, in_lat: null, in_lng: null, meal_minutes: 0,
  };
  assert.equal(workedMs(entry) / 36e5, 8.5);
});

test("7th consecutive day uses overtime then double time", () => {
  assert.deepEqual(otSplit([9, 9, 9, 9, 9, 9, 9]), { regular: 40, overtime: 22, double: 1 });
});

test("a gap in the week is not a 7th day", () => {
  const s = otSplit([9, 9, 9, 9, 9, 9, 0]);
  assert.equal(s.regular, 40);
  assert.equal(s.overtime, 14);
  assert.equal(s.double, 0);
});

test("period split applies the weekly rule across two weeks", () => {
  const days = [
    ...["2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04"].map((date) => ({ date, hours: 8 })),
    ...["2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11"].map((date) => ({ date, hours: 9 })),
  ];
  const split = periodOtSplit(days);
  assert.equal(split.regular, 80);
  assert.equal(split.overtime, 5);
});

test("pay period default uses known batch dates and does not invent a frequency", () => {
  const chosen = defaultPeriod([
    { period_start: "2026-11-28", period_end: "2026-12-11", pay_date: "2026-12-18", source: "Payroll batch", status: "Open" },
  ], "2026-12-24");
  assert.equal(chosen.period_start, "2026-11-28");
  assert.equal(customPeriod("2026-12-01", "2026-12-15")?.source, "Custom range");
  assert.equal(defaultPeriod([], "2026-12-24").period_start, "2026-12-24");
});

test("meal confirmation is required only after 5 hours", () => {
  assert.equal(mealRequired("2026-12-01T15:00:00.000Z", "2026-12-01T19:00:00.000Z"), false);
  assert.equal(suggestedMealStatus("2026-12-01T15:00:00.000Z", new Date("2026-12-01T19:00:00.000Z")), "Not required");
});

test("xlsx workbook is a zip and stays hours-only", () => {
  const bytes = buildXlsx([
    { name: "About", rows: [["Hours only", "Pay is calculated in QuickBooks Online Payroll."]] },
    { name: "Daily detail", rows: [["Employee", "Paid hours"]] },
    { name: "Missing punches", rows: [["Kind"]] },
    { name: "Correction history", rows: [["Kind"]] },
  ]);
  assert.equal(bytes[0], 0x50);
  assert.equal(bytes[1], 0x4b);
  const text = new TextDecoder().decode(bytes);
  assert.match(text, /Hours only/);
  assert.match(text, /Daily detail/);
  assert.match(text, /Missing punches/);
  assert.match(text, /Correction history/);
  assert.doesNotMatch(text, /wage|net pay|hourly rate/i);
});
