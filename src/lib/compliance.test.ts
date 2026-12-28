import { test } from "node:test";
import assert from "node:assert/strict";
import { dirDisplayStatus, libraryCategories } from "./compliance.ts";

test("an expired DIR registration never displays as Current", () => {
  const shown = dirDisplayStatus("2026-06-30");
  assert.equal(shown.status, "Expired");
  assert.match(shown.text, /Expired/);
});

test("a confirmed future renewal can display as Current from the date", () => {
  const shown = dirDisplayStatus("2026-06-30", "2027-06-30");
  assert.equal(shown.status, "Current");
});

test("library filters include Policy, Handbook, and any other stored category", () => {
  const cats = libraryCategories(["Policy", "Handbook", "Insurance", "Site plan"]);
  assert.ok(cats.includes("Policy"));
  assert.ok(cats.includes("Handbook"));
  assert.ok(cats.includes("Site plan"));
});
