// Wall-clock time math with Intl only. A flight is stored as typed ("08:15") with its
// airport's zone; these turn that into a real moment to compare, sort and measure. They
// never depend on the computer's own zone.

type Parts = { year: number; month: number; day: number; hour: number; minute: number };

function partsAt(at: Date, zone: string): Parts {
  const found = new Intl.DateTimeFormat("en", {
    timeZone: zone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(at);
  const get = (type: string) => Number(found.find((p) => p.type === type)?.value);
  return { year: get("year"), month: get("month"), day: get("day"), hour: get("hour"), minute: get("minute") };
}

// The zone's offset from UTC at a moment, in minutes.
function offsetMinutes(at: Date, zone: string): number {
  const p = partsAt(at, zone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute);
  return Math.round((asUtc - Math.floor(at.getTime() / 60_000) * 60_000) / 60_000);
}

// The moment the zone's clock shows `day` ("2027-05-08") at `time` ("08:15"). Guess in UTC,
// correct by the offset, then once more in case the first guess sat across a clock change.
export function wallClockToInstant(day: string, time: string, zone: string): Date {
  const [year, month, dayOfMonth] = day.split("-").map(Number);
  const [hour, minute] = time.split(":").map(Number);
  const wall = Date.UTC(year, month - 1, dayOfMonth, hour, minute);
  let instant = wall - offsetMinutes(new Date(wall), zone) * 60_000;
  instant = wall - offsetMinutes(new Date(instant), zone) * 60_000;
  return new Date(instant);
}

// The zone's calendar day and minutes since midnight at a moment.
export function minutesOnClock(at: Date, zone: string): { day: string; minutes: number } {
  const p = partsAt(at, zone);
  const pad = (n: number) => String(n).padStart(2, "0");
  return { day: `${p.year}-${pad(p.month)}-${pad(p.day)}`, minutes: p.hour * 60 + p.minute };
}

// "2h 40m", "45m", "12h".
export function durationLabel(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest}m`;
  return rest === 0 ? `${hours}h` : `${hours}h ${rest}m`;
}
