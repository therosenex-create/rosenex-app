import { test } from 'node:test';
import assert from 'node:assert/strict';
import { enqueuePhoto, MAX_PHOTO_ATTEMPTS, photosReady, syncPhotos, type PhotoItem } from './photos.ts';

const photo = (id: string, attempts = 0): PhotoItem => ({
  id, projectId: 'p', reportId: 'r', uri: `file://${id}.jpg`, name: `${id}.jpg`, description: 'North lot', takenAt: '2026-12-12T16:00:00.000Z', attempts,
});

test('the same photo is not queued twice', () => {
  const q = enqueuePhoto(enqueuePhoto([], photo('a')), photo('a'));
  assert.equal(q.length, 1);
});

test('a failed upload stays queued and a success leaves', async () => {
  const result = await syncPhotos([photo('ok'), photo('no')], async (item) => {
    if (item.id === 'no') throw new Error('Network request failed');
  });
  assert.equal(result.left.length, 1);
  assert.equal(result.left[0].id, 'no');
  assert.equal(result.left[0].attempts, 1);
});

test('a photo stops retrying on its own after the attempt cap', () => {
  const tired = photo('x', MAX_PHOTO_ATTEMPTS);
  assert.equal(photosReady([tired]).length, 0);
});
