// How long a report window ran, in whole hours.
//
// The morning report can cover less than an hour, and rounding that to "1 hour"
// claims a span nobody measured. Anything under an hour is reported as such.

/**
 * @param {number | string | null | undefined} hours
 * @returns {{ underHour: boolean, hours: number }} `hours` is 0 when the window
 *   is shorter than an hour, so callers use it only when `underHour` is false.
 */
export function windowHours(hours) {
  const value = Number(hours);
  if (!Number.isFinite(value) || value < 1) return { underHour: true, hours: 0 };
  return { underHour: false, hours: Math.max(1, Math.round(value)) };
}
