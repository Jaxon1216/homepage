/** Last calendar date of a validated YYYY-MM month, independent of local time zone.
 * @param {string} month
 */
export function monthEndDate(month) {
  const date = new Date(month + "-01T00:00:00Z");
  date.setUTCMonth(date.getUTCMonth() + 1, 0);
  return date.toISOString().slice(0, 10);
}
