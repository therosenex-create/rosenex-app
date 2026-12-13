import { test } from 'node:test';
import assert from 'node:assert/strict';
import { consentFor, visibleDocs, type PayDoc } from './documents.ts';

const doc = (id: string, doc_type: string): PayDoc => ({
  id, doc_type, pay_date: null, pay_period_start: null, pay_period_end: null, tax_year: 2026, storage_path: `${id}.pdf`,
});

test('a W-2 employee does not see contractor files', () => {
  const docs = [doc('a', 'W-2'), doc('b', 'W-4'), doc('c', 'Pay stub'), doc('d', '1099-NEC'), doc('e', 'W-9')];
  assert.deepEqual(visibleDocs(docs, 'w2').map((d) => d.id), ['a', 'b', 'c']);
});

test('a contractor does not see W-2 files or pay stubs', () => {
  const docs = [doc('a', 'W-2'), doc('b', 'Pay stub'), doc('c', '1099-NEC'), doc('d', 'W-9')];
  assert.deepEqual(visibleDocs(docs, 'contractor').map((d) => d.id), ['c', 'd']);
});

test('consent follows the document', () => {
  assert.equal(consentFor('Pay stub'), 'Electronic pay statements');
  assert.equal(consentFor('W-2'), 'Electronic W-2');
  assert.equal(consentFor('W-4'), 'Electronic W-2');
  assert.equal(consentFor('1099-NEC'), 'Electronic 1099');
  assert.equal(consentFor('W-9'), 'Electronic 1099');
});
