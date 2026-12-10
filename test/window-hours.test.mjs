// The morning report's window, in hours.
//
// It used to floor the span at 1, so a 20-minute window read "in 1 hours" and a
// missing span read the same. Under an hour now says so instead.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { windowHours } from '../src/window.mjs';

test('a window shorter than an hour is not rounded up to one', () => {
  assert.deepEqual(windowHours(0.33), { underHour: true, hours: 0 });
  assert.deepEqual(windowHours(0), { underHour: true, hours: 0 });
});

test('a missing or unusable span reads as under an hour, not as 1', () => {
  assert.equal(windowHours(undefined).underHour, true);
  assert.equal(windowHours(null).underHour, true);
  assert.equal(windowHours('').underHour, true);
  assert.equal(windowHours('n/a').underHour, true);
});

test('a window of an hour or more keeps whole hours', () => {
  assert.deepEqual(windowHours(1), { underHour: false, hours: 1 });
  assert.deepEqual(windowHours(2.4), { underHour: false, hours: 2 });
  assert.deepEqual(windowHours('8'), { underHour: false, hours: 8 });
});
