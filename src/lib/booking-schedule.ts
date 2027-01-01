import type { BookingFacts, BookingView, FlightFacts, StayFacts } from "@/lib/booking-view";
import { sortKey } from "@/lib/schedule-options";
import { minutesOnClock, wallClockToInstant } from "@/lib/zoned-time";

// Where bookings sit on the schedule. Pure: bookings are never copied into the schedule,
// they are placed on the day cards each time the schedule opens.

// A booking's start moment: a flight's leaving moment in its own airport's zone, a stay's
// check-in at its time (14:00 when none) on the trip's clock.
function startOf(view: BookingView, tripZone: string): Date {
  return view.kind === "flight"
    ? wallClockToInstant(view.from.day, view.from.time, view.from.zone)
    : wallClockToInstant(view.checkIn.day, view.checkIn.time ?? "14:00", tripZone);
}

// Earliest first; two at the same moment go by when they were added.
export function sortBookings<T extends BookingView>(bookings: T[], tripZone: string): T[] {
  const start = new Map(bookings.map((view) => [view.id, startOf(view, tripZone).getTime()]));
  return [...bookings].sort(
    (a, b) =>
      start.get(a.id)! - start.get(b.id)! || a.createdAt.getTime() - b.createdAt.getTime(),
  );
}

export type BookingRow = {
  key: string;
  bookingId: string;
  kind: "flight" | "stay";
  day: string;
  when: string; // "08:15", "Check-in"
  title: string;
  detail: string | null;
  sortKey: number;
};

// Where a flight moment sorts among the items of `day`: its minutes on the trip's clock, or
// just before / after the whole day when the trip's clock says it is another day.
function flightKey(at: Date, day: string, tripZone: string): number {
  const clock = minutesOnClock(at, tripZone);
  if (clock.day === day) return clock.minutes + 0.5;
  return clock.day < day ? -0.5 : 1439.5;
}

function flightRows(view: FlightFacts, tripZone: string): BookingRow[] {
  const { from, to } = view;
  const rows: BookingRow[] = [
    {
      key: `${view.id}-leave`,
      bookingId: view.id,
      kind: "flight",
      day: from.day,
      when: from.time,
      title: `Flight to ${to.place}`,
      detail: `${view.flightNumber} · leaves ${from.time} ${from.place} time, lands ${to.time} ${to.place} time`,
      sortKey: flightKey(wallClockToInstant(from.day, from.time, from.zone), from.day, tripZone),
    },
  ];
  if (to.day !== from.day) {
    rows.push({
      key: `${view.id}-land`,
      bookingId: view.id,
      kind: "flight",
      day: to.day,
      when: to.time,
      title: `Land in ${to.place}`,
      detail: `${view.flightNumber} · ${to.time} ${to.place} time`,
      sortKey: flightKey(wallClockToInstant(to.day, to.time, to.zone), to.day, tripZone),
    });
  }
  return rows;
}

function stayRows(view: StayFacts): BookingRow[] {
  const minutes = (time: string) => {
    const [hours, mins] = time.split(":").map(Number);
    return hours * 60 + mins + 0.5;
  };
  const { checkIn, checkOut } = view;
  return [
    {
      key: `${view.id}-in`,
      bookingId: view.id,
      kind: "stay",
      day: checkIn.day,
      when: checkIn.time ?? "Check-in",
      title: `Check in at ${view.name}`,
      detail: view.address,
      sortKey: checkIn.time ? minutes(checkIn.time) : 720.25,
    },
    {
      key: `${view.id}-out`,
      bookingId: view.id,
      kind: "stay",
      day: checkOut.day,
      when: checkOut.time ?? "Check-out",
      title: `Check out of ${view.name}`,
      detail: null,
      sortKey: checkOut.time ? minutes(checkOut.time) : 0.25,
    },
  ];
}

// Every schedule row the bookings make, on the trip's days only. A booking off the trip days
// still shows on the Bookings tab, just not here.
export function scheduleRowsFor(
  bookings: BookingFacts[],
  tripZone: string,
  tripDays: string[],
): BookingRow[] {
  const days = new Set(tripDays);
  return bookings
    .flatMap((view) => (view.kind === "flight" ? flightRows(view, tripZone) : stayRows(view)))
    .filter((row) => days.has(row.day));
}

export type DayEntry<T> =
  | { type: "item"; item: T }
  | { type: "booking"; row: BookingRow };

// One day's schedule items and booking rows in one order: by sort key, items before bookings
// at the same key, then by when the item was added. Items without that time (the saved copy)
// keep the order they came in.
export function mergeDay<T extends { slot: string; time: string | null; createdAt?: Date }>(
  items: T[],
  rows: BookingRow[],
): DayEntry<T>[] {
  const entries = [
    ...items.map((item) => ({
      entry: { type: "item", item } as DayEntry<T>,
      key: sortKey(item.slot, item.time),
      added: item.createdAt?.getTime() ?? 0,
    })),
    ...rows.map((row) => ({
      entry: { type: "booking", row } as DayEntry<T>,
      key: row.sortKey,
      added: Infinity,
    })),
  ];
  return entries
    .sort((a, b) => a.key - b.key || (a.added === b.added ? 0 : a.added < b.added ? -1 : 1))
    .map((e) => e.entry);
}
