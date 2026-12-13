import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DocRowSavedError, docsReady, employeeDocFileName, employeeDocPath, enqueueDoc, looksLikeSsn,
  MAX_DOC_ATTEMPTS, syncDocs, type DocUpload,
} from './employeeDocs.ts';

const item = (id: string, attempts = 0, rowSaved = false): DocUpload => ({
  id, category: 'Certification', name: 'OSHA 30', issuer: null, documentNumber: null,
  issuedOn: null, expiresOn: null, replacesId: null, uri: `file://${id}.jpg`, fileName: `${id}.jpg`,
  rowSaved, attempts,
});

test('a file name cannot leave the employee folder', () => {
  assert.equal(employeeDocFileName('../secret.pdf'), '_secret.pdf');
  assert.equal(employeeDocPath('owner', 'doc', 'card.jpg'), 'owner/doc/card.jpg');
  assert.equal(employeeDocFileName('   '), 'document');
});

test('a Social Security number is recognized and a license number is not', () => {
  assert.equal(looksLikeSsn('123-45-6789'), true);
  assert.equal(looksLikeSsn('123456789'), true);
  assert.equal(looksLikeSsn('D1234567'), false);
});

test('the same document is not queued twice', () => {
  assert.equal(enqueueDoc(enqueueDoc([], item('a')), item('a')).length, 1);
});

test('a failed upload stays queued and remembers that the row was saved', async () => {
  const result = await syncDocs([item('ok'), item('no')], async (row) => {
    if (row.id === 'no') throw new DocRowSavedError('Network request failed');
    return true;
  });
  assert.equal(result.left.length, 1);
  assert.equal(result.left[0].id, 'no');
  assert.equal(result.left[0].rowSaved, true);
  assert.equal(result.left[0].attempts, 1);
});

test('a document stops retrying on its own after the attempt cap', () => {
  assert.equal(docsReady([item('x', MAX_DOC_ATTEMPTS)]).length, 0);
});
