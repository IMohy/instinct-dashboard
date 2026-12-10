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
 * @returns {{ max: number, index: number, total: number }} `index` is -1 when
 *   no bucket has a count above zero, so callers must check it before reading
 *   a label off `items`.
 */
export function peakOf(items) {
  const counts = items.map((i) => Number(i.count) || 0);
  // The bars are scaled against a floor of 1 so a single update in an hour
  // still has a visible height. That floor is why an all-zero window cannot be
  // found by looking for a bucket equal to `max`.
  const max = Math.max(1, ...counts);
  const index = counts.indexOf(max);
  const total = counts.reduce((a, b) => a + b, 0);
  return { max, index, total };
}
