// The signal card's peak, including the window where there is no peak at all.
//
// An idle overnight window has every hourly bucket at 0. The card used to look
// for the bucket equal to the bar scale's floor of 1, find nothing, and then
// read items[-1] for the hint line. That threw, renderAll stopped at the signal
// card, and the page told the operator "Server unreachable" while /api/status was
// answering normally. These tests pin the peak down so that cannot come back.
//
// No port is used here on purpose: `node --test` runs the test files in
// parallel, and the server tests already own the 32xx ports.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { peakOf, updatesSummary } from '../src/signal.mjs';

const buckets = (...counts) => counts.map((count, k) => ({ label: `${k}:00`, count }));

test('an all-zero timeline has no peak to point at', () => {
  const items = buckets(0, 0, 0, 0, 0, 0, 0, 0);
  const peak = peakOf(items);

  assert.equal(peak.total, 0);
  assert.equal(peak.index, -1, 'no bucket holds the peak, so the caller gets no index');
  assert.equal(peak.max, 1, 'the bar scale keeps its floor of 1');
});

test('the peak is the first bucket that reaches the highest count', () => {
  const items = buckets(0, 4, 4, 1);
  const peak = peakOf(items);

  assert.equal(peak.max, 4);
  assert.equal(peak.index, 1);
  assert.equal(peak.total, 9);
  assert.equal(items[peak.index].label, '1:00');
});

test('a single update in an hour still gets a peak', () => {
  const items = buckets(0, 0, 1, 0);
  const peak = peakOf(items);

  assert.equal(peak.max, 1);
  assert.equal(peak.index, 2);
  assert.equal(peak.total, 1);
});

test('counts that arrive as strings still rank', () => {
  const items = [{ label: 'a', count: '3' }, { label: 'b', count: '7' }];
  const peak = peakOf(items);

  assert.equal(peak.max, 7);
  assert.equal(peak.index, 1);
  assert.equal(peak.total, 10);
});

test('a missing or unusable count counts as zero', () => {
  const items = [{ label: 'a' }, { label: 'b', count: null }, { label: 'c', count: 'n/a' }];
  const peak = peakOf(items);

  assert.equal(peak.total, 0);
  assert.equal(peak.index, -1);
});

test('the real peak is 0 for an empty window, and the bar scale still has its floor', () => {
  const peak = peakOf(buckets(0, 0, 0));

  assert.equal(peak.highest, 0, 'nothing happened, so there is no peak to report');
  assert.equal(peak.max, 1, 'the bars keep their floor of 1');
  assert.equal(peak.index, -1);
});

test('the UPDATES card says there were no updates instead of claiming a peak of 1', () => {
  const summary = updatesSummary(buckets(0, 0, 0, 0, 0, 0, 0, 0), 8);

  assert.equal(summary.empty, true);
  assert.equal(summary.peak, 0, 'a peak of 1 here would be the scale floor, not a measurement');
  assert.equal(summary.hours, 8);
});

test('the UPDATES card reports the real peak when the window has updates', () => {
  const summary = updatesSummary(buckets(0, 29, 12, 0), 8);

  assert.equal(summary.empty, false);
  assert.equal(summary.peak, 29);
});

test('an empty timeline reads as empty, not as a peak', () => {
  const summary = updatesSummary([], 8);

  assert.equal(summary.empty, true);
  assert.equal(summary.peak, 0);
});
