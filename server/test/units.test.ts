// The minutes-to-units rules, checked against the published thresholds.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { minutesToUnits } from '../src/lib/units.js';

test('8-minute rule thresholds', () => {
  assert.equal(minutesToUnits(7, 'eight_minute'), 0);
  assert.equal(minutesToUnits(8, 'eight_minute'), 1);
  assert.equal(minutesToUnits(22, 'eight_minute'), 1);
  assert.equal(minutesToUnits(23, 'eight_minute'), 2);
  assert.equal(minutesToUnits(37, 'eight_minute'), 2);
  assert.equal(minutesToUnits(38, 'eight_minute'), 3);
  assert.equal(minutesToUnits(45, 'eight_minute'), 3);
  assert.equal(minutesToUnits(53, 'eight_minute'), 4);
  assert.equal(minutesToUnits(68, 'eight_minute'), 5);
});

test('midpoint rule counts a leftover of 8 minutes or more', () => {
  assert.equal(minutesToUnits(7, 'midpoint'), 0);
  assert.equal(minutesToUnits(8, 'midpoint'), 1);
  assert.equal(minutesToUnits(15, 'midpoint'), 1);
  assert.equal(minutesToUnits(22, 'midpoint'), 1);
  assert.equal(minutesToUnits(23, 'midpoint'), 2);
  assert.equal(minutesToUnits(45, 'midpoint'), 3);
});

test('flat rule is one unit whatever the minutes, and zero minutes is zero', () => {
  assert.equal(minutesToUnits(5, 'flat'), 1);
  assert.equal(minutesToUnits(90, 'flat'), 1);
  assert.equal(minutesToUnits(0, 'flat'), 0);
  assert.equal(minutesToUnits(null, 'eight_minute'), 0);
});
