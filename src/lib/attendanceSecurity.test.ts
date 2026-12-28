import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const sql = readFileSync(new URL("../../supabase/migrations/0019_attendance_writer_lock.sql", import.meta.url), "utf8");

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
