// The signal card draws an hourly timeline and names its peak. Both the drawing
// and the hint line need the same peak, so it is worked out here, once, in a
// shape a test can call without a browser.
//
// The one case that matters: a window with no updates at all. Every bucket is
// zero, there is no peak, and the answer has to say so instead of handing back
// an index the caller would use on the array.

/**
 * Peak of an hourly timeline.
 *
 * @param {{ count?: number | string | null }[]} items
 * @returns {{ max: number, highest: number, index: number, total: number }}
 *   `highest` is the real peak and is 0 when nothing happened; `max` is the bar
 *   scale, which keeps a floor of 1 so a single update still has a height;
 *   `index` is -1 when no bucket is above zero, so callers must check it before
 *   reading a label off `items`.
 */
export function peakOf(items) {
  const counts = items.map((i) => Number(i.count) || 0);
  // The bars are scaled against a floor of 1 so a single update in an hour
  // still has a visible height. That floor is why an all-zero window cannot be
  // found by looking for a bucket equal to `max`.
  const highest = counts.reduce((a, b) => Math.max(a, b), 0);
  const max = Math.max(1, highest);
  const index = highest > 0 ? counts.indexOf(highest) : -1;
  const total = counts.reduce((a, b) => a + b, 0);
  return { max, highest, index, total };
}

/**
 * What the UPDATES card says under its number, so the card never claims a peak
 * that nobody produced. An empty window has a real peak of 0, not the scale's
 * floor of 1.
 *
 * @param {{ count?: number | string | null }[]} items
 * @param {number} hours
 * @returns {{ empty: boolean, peak: number, hours: number }}
 */
export function updatesSummary(items, hours) {
  const { highest, total } = peakOf(items);
  return { empty: total === 0, peak: highest, hours };
}
