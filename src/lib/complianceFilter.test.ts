import { test } from "node:test";
import assert from "node:assert/strict";
import { filterCompanyDocs, paginateDocs, sortCompanyDocs, type FilterableDoc } from "./complianceFilter.ts";

const docs: FilterableDoc[] = [
  { name: "CSLB license", category: "License", holder: "Company", holder_id: null, number: "123", file_name: "cslb.pdf", issuer: "CSLB", notes: null, expires_on: "2027-06-30", path: "a" },
  { name: "OSHA 30", category: "Certification", holder: "Walter", holder_id: "w1", number: null, file_name: "very-long-osha-certificate-file-name.pdf", issuer: null, notes: null, expires_on: "2020-01-01", path: "b" },
  { name: "W-9", category: "Tax / W-9", holder: "Company", holder_id: null, number: null, file_name: null, issuer: null, notes: null, expires_on: null, path: null },
];

test("compliance search matches a long file name and holder", () => {
  const found = filterCompanyDocs(docs, { q: "osha-certificate", category: "", expiry: "all", holder: "all", missingOnly: false });
  assert.equal(found.length, 1);
  assert.equal(found[0].holder, "Walter");
});

test("expired and missing-file filters stay independent", () => {
  const expired = filterCompanyDocs(docs, { q: "", category: "", expiry: "expired", holder: "all", missingOnly: false });
  const missing = filterCompanyDocs(docs, { q: "", category: "", expiry: "all", holder: "company", missingOnly: true });
  assert.equal(expired.length, 1);
  assert.equal(missing[0].name, "W-9");
});

test("expiry sort puts the soonest dated document first and undated last", () => {
  const sorted = sortCompanyDocs(docs, "expiry");
  assert.equal(sorted[0].name, "OSHA 30");
  assert.equal(sorted[sorted.length - 1].name, "W-9");
});

test("pagination keeps a large register in pages of 25", () => {
  const many = Array.from({ length: 763 }, (_, i) => i);
  const page = paginateDocs(many, 2);
  assert.equal(page.pages, 31);
  assert.equal(page.from, 26);
  assert.equal(page.to, 50);
  assert.equal(page.rows.length, 25);
});
