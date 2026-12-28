import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const sql = readFileSync(new URL("../../supabase/migrations/0019_attendance_writer_lock.sql", import.meta.url), "utf8");
const later = readFileSync(new URL("../../supabase/migrations/0021_admin_punch_source_guard.sql", import.meta.url), "utf8");
const closed = readFileSync(new URL("../../supabase/migrations/0022_admin_closed_punch.sql", import.meta.url), "utf8");
const addPunch = readFileSync(new URL("../app/(app)/office/actions.ts", import.meta.url), "utf8");

test("clients cannot execute the attendance writer or its trigger helpers", () => {
  assert.match(sql, /revoke all on function public\.record_attendance_event/);
  assert.match(sql, /revoke all on function public\.sync_attendance_events/);
  assert.match(sql, /revoke all on function public\.guard_attendance_event/);
  assert.match(sql, /from public, anon, authenticated/);
});

test("a direct writer call is refused and the stored punch is the only source", () => {
  assert.match(sql, /pg_trigger_depth\(\) < 1/);
  assert.match(sql, /select \* into stored from public\.time_entries where id = p_entry\.id/);
  assert.match(sql, /stored\.user_id/);
  assert.doesNotMatch(sql, /p_verified/);
  assert.match(sql, /Attendance events are written only by the trusted punch path/);
});

test("administrator punches use an allowed source and are not GPS-verified", () => {
  assert.match(addPunch, /source: "Admin"/);
  assert.doesNotMatch(addPunch, /source: "Office"/);
  assert.match(later, /revoke all on function public\.record_attendance_event/);
  assert.match(later, /from public, anon, authenticated/);
  assert.match(later, /stored\.source in \('Admin', 'Correction', 'Office'\)/);
  assert.match(later, /stored\.user_id is distinct from auth\.uid\(\)/);
  assert.match(later, /new\.source := 'Admin'/);
  assert.match(later, /Not independently GPS-verified/);
  assert.match(later, /source in \('App', 'Web'\) then 'Offline'/);
});

test("an administrator close keeps the original source and records the close", () => {
  assert.match(closed, /admin_closed_at/);
  assert.match(closed, /new\.admin_closed_by := auth\.uid\(\)/);
  assert.match(closed, /new\.user_id is distinct from auth\.uid\(\)/);
  assert.match(closed, /if old\.clock_out is null and new\.clock_out is not null/);
  assert.doesNotMatch(closed, /admin_closed_at := now\(\);\s*new\.source/);
  assert.match(closed, /Does not change source labels/);
});
