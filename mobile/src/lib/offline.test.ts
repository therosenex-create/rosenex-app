import { test } from 'node:test';
import assert from 'node:assert/strict';
import { permanentPunchError, syncPunches, upsertQueue, type QueueItem, type ShiftItem } from './offline.ts';

const shift = (id: string, clockOut: string | null = null): ShiftItem => ({
  kind: 'shift', clientId: id, jobId: 'job', jobName: 'Lot', clockIn: '2026-12-11T15:00:00.000Z', clockOut,
  inLat: 1, inLng: 2, inAcc: 12, inStatus: 'captured', outLat: null, outLng: null, outAcc: null, outStatus: null, meal: null,
});

test('clocking out updates the queued clock-in instead of adding a second punch', () => {
  const open = shift('a');
  const closed = shift('a', '2026-12-11T23:30:00.000Z');
  closed.meal = { status: 'Taken as scheduled', mealStart: null, mealEnd: null, note: null };
  closed.outLat = 3;
  const q = upsertQueue(upsertQueue([], open), closed);
  assert.equal(q.length, 1);
  assert.equal((q[0] as ShiftItem).clockIn, open.clockIn);
  assert.equal((q[0] as ShiftItem).clockOut, closed.clockOut);
  assert.equal((q[0] as ShiftItem).meal?.status, 'Taken as scheduled');
  assert.equal((q[0] as ShiftItem).inLat, 1);
});

test('a synced punch leaves the queue and a network failure stays', async () => {
  const items: QueueItem[] = [shift('ok'), shift('later')];
  const seen: string[] = [];
  const result = await syncPunches(items, {
    async recordShift(item) {
      seen.push(item.clientId);
      if (item.clientId === 'later') throw new Error('Network request failed');
    },
    async closeShift() { throw new Error('unused'); },
  });
  assert.deepEqual(seen, ['ok', 'later']);
  assert.equal(result.left.length, 1);
  assert.equal((result.left[0] as ShiftItem).clientId, 'later');
});

test('a punch the server will never accept is dropped', async () => {
  const result = await syncPunches([shift('old')], {
    async recordShift() { throw new Error('Offline punches older than 72 hours must be entered as a correction request'); },
    async closeShift() { throw new Error('unused'); },
  });
  assert.equal(result.left.length, 0);
  assert.equal(permanentPunchError(result.errors[0]), true);
});
