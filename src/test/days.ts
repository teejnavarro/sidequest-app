// For tests only. A calendar day ("YYYY-MM-DD") counted from today, so a made-up trip that must
// still be running never ends because the real date moved on. Use offsets of two days or more:
// "today" here is UTC's, and a trip's own zone can be a day away from it.
export function dayFromToday(offset: number): string {
  return new Date(Date.now() + offset * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
}
