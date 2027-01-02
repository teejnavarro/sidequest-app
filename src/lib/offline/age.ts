// How long a phone may show friends' payment details without having reached Sidequest.

const HOUR = 60 * 60 * 1000;
const LIMIT = 7 * 24 * HOUR;

// Times are in milliseconds. `newestSeen` is the latest time this phone's clock has shown, so
// turning the clock back gains nothing. A clock more than an hour before the last contact was
// turned back, or was wrong then.
export function detailsExpired({ now, reachedAt, newestSeen }: { now: number; reachedAt: number; newestSeen: number }): boolean {
  return Math.max(now, newestSeen) - reachedAt >= LIMIT || now < reachedAt - HOUR;
}
