/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  pacificInstant, pacificWeekStart, defaultMealWindow, defaultFitsShift, mealRequired, premiumReason, paidHours, formatTime,
} from './meal.ts';

const at = (iso: string) => new Date(iso);

test('12:00 Pacific in winter is 20:00 UTC, in summer 19:00 UTC', () => {
  assert.equal(pacificInstant('2026-12-10', '12:00').toISOString(), '2026-12-10T20:00:00.000Z');
  assert.equal(pacificInstant('2026-07-10', '12:00').toISOString(), '2026-07-10T19:00:00.000Z');
});

test('default meal window is 12:00 to 12:30 on the shift date', () => {
  const w = defaultMealWindow(at('2026-12-10T15:00:00Z')); // 7:00 AM PST
  assert.equal(formatTime(w.start), '12:00 PM');
  assert.equal(formatTime(w.end), '12:30 PM');
});

test('shifts of 5 hours or less need no meal', () => {
  assert.equal(mealRequired(at('2026-12-10T15:00:00Z'), at('2026-12-10T20:00:00Z')), false);
  assert.equal(mealRequired(at('2026-12-10T15:00:00Z'), at('2026-12-10T20:01:00Z')), true);
});

test('7:00 to 3:30 shift: 12:00 meal fits, no premium, 8.0 paid hours', () => {
  const inn = at('2026-12-10T15:00:00Z'), out = at('2026-12-10T23:30:00Z');
  assert.equal(defaultFitsShift(inn, out), true);
  assert.equal(premiumReason('Taken as scheduled', inn, defaultMealWindow(inn)), null);
  assert.equal(paidHours(inn, out, 30), 8);
});

test('6:00 AM start: 12:00 meal is after the 5th hour', () => {
  const inn = at('2026-12-10T14:00:00Z');
  assert.equal(premiumReason('Taken as scheduled', inn, defaultMealWindow(inn)), 'Meal started after the 5th hour');
});

test('missed and short meals flag a premium; unconfirmed meal is paid', () => {
  const inn = at('2026-12-10T15:00:00Z'), out = at('2026-12-10T23:30:00Z');
  assert.equal(premiumReason('Not taken', inn), 'Meal not taken');
  assert.equal(premiumReason('Taken at another time', inn,
    { start: at('2026-12-10T19:00:00Z'), end: at('2026-12-10T19:15:00Z') }), 'Meal shorter than 30 minutes');
  assert.equal(paidHours(inn, out, 0), 8.5);
});

test('shift ending before noon: default does not fit', () => {
  assert.equal(defaultFitsShift(at('2026-12-10T14:00:00Z'), at('2026-12-10T19:30:00Z')), false);
});

test('week starts Monday midnight Pacific', () => {
  // Thursday Dec 10 2026, 8 PM Pacific = Fri 04:00 UTC
  assert.equal(pacificWeekStart(new Date('2026-12-11T04:00:00Z')).toISOString(), '2026-12-07T08:00:00.000Z');
  // Sunday Dec 13 2026 noon Pacific belongs to the week of Dec 7
  assert.equal(pacificWeekStart(new Date('2026-12-13T20:00:00Z')).toISOString(), '2026-12-07T08:00:00.000Z');
});
