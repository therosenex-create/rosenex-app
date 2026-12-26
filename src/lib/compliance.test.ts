import { test } from "node:test";
import assert from "node:assert/strict";
import { dirDisplayStatus } from "./compliance.ts";

test("an expired DIR registration never displays as Current", () => {
  const shown = dirDisplayStatus("2026-06-30");
  assert.equal(shown.status, "Expired");
  assert.match(shown.text, /Expired/);
});

test("a confirmed future renewal can display as Current from the date", () => {
  const shown = dirDisplayStatus("2026-06-30", "2027-06-30");
  assert.equal(shown.status, "Current");
});
