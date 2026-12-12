import { test } from 'node:test';
import assert from 'node:assert/strict';
import { californiaWeek } from './overtime.ts';

test('seven 9-hour days: 40 regular, 22 overtime, 1 double', () => {
  const s = californiaWeek([9, 9, 9, 9, 9, 9, 9]);
  assert.deepEqual(s, { regular: 40, overtime: 22, double: 1 });
});

test('a gap in the week is not a 7th consecutive day', () => {
  const s = californiaWeek([9, 9, 9, 9, 9, 9, 0]);
  assert.equal(s.regular, 40);
  assert.equal(s.overtime, 14);
  assert.equal(s.double, 0);
});

test('one 13-hour day is 8 regular, 4 overtime, 1 double', () => {
  assert.deepEqual(californiaWeek([13, 0, 0, 0, 0, 0, 0]), { regular: 8, overtime: 4, double: 1 });
});

test('10, 13, 9, 9, 9 matches the office timesheet example', () => {
  assert.deepEqual(californiaWeek([10, 13, 9, 9, 9, 0, 0]), { regular: 40, overtime: 9, double: 1 });
});
