import "server-only";
import { and, desc, eq, isNotNull, isNull, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { user } from "@/db/auth-schema";
import { booking, cost, trip, tripMember } from "@/db/trip-schema";
import { airportByCode } from "@/lib/airports";
import { sortBookings } from "@/lib/booking-schedule";
import type { BookingInput, FlightEndInput } from "@/lib/booking-input";
import type { BookingView, FlightEnd, LoggedCost } from "@/lib/booking-view";
import { firstNameOf } from "@/lib/display-name";
import { isMemberOf, planOpen } from "@/lib/ideas";
import { timeZonePlace } from "@/lib/trip-options";
import { placeOf } from "@/lib/web-link";
import { wallClockToInstant } from "@/lib/zoned-time";

// The privacy layer for flight and stay bookings, next to schedule.ts. Same rules: every
// function checks that the person is a member of the trip inside the same database query, so
// a stranger can never get a row or change one. Any member may add, edit or delete. Nothing
// here ever returns an email address. Pages and actions must not query the booking table
// any other way. Two exceptions to "only the booking table": loggedCosts below reads `cost` and
// `trip_member` to show which bookings were logged as a paid cost, and deleteBooking moves those
// costs to the trash.

export type { BookingView } from "@/lib/booking-view";

const columns = {
  id: booking.id,
  kind: booking.kind,
  name: booking.name,
  flightNumber: booking.flightNumber,
  fromCode: booking.fromCode,
  toCode: booking.toCode,
  fromName: booking.fromName,
  toName: booking.toName,
  fromZone: booking.fromZone,
  toZone: booking.toZone,
  startDay: booking.startDay,
  startTime: booking.startTime,
  endDay: booking.endDay,
  endTime: booking.endTime,
  address: booking.address,
  reference: booking.reference,
  notes: booking.notes,
  pricePerPerson: booking.pricePerPerson,
  priceCurrency: booking.priceCurrency,
  createdAt: booking.createdAt,
  updatedByName: user.name,
};

type Row = {
  id: string;
  kind: string;
  name: string;
  flightNumber: string | null;
  fromCode: string | null;
  toCode: string | null;
  fromName: string | null;
  toName: string | null;
  fromZone: string | null;
  toZone: string | null;
  startDay: string;
  startTime: string | null;
  endDay: string;
  endTime: string | null;
  address: string | null;
  reference: string | null;
  notes: string | null;
  pricePerPerson: number | null;
  priceCurrency: string | null;
  createdAt: Date;
  updatedByName: string;
};

function flightEnd(
  code: string | null,
  name: string | null,
  zone: string,
  day: string,
  time: string,
): FlightEnd {
  if (code) {
    // A code that left the list later still shows as the code.
    return { code, label: code, place: airportByCode(code)?.city ?? code, zone, day, time };
  }
  return { code: null, label: name ?? "", place: timeZonePlace(zone) ?? zone, zone, day, time };
}

const DAY_MS = 86_400_000;

function toView(row: Row, logged: LoggedCost | null): BookingView {
  const shared = {
    id: row.id,
    reference: row.reference,
    notes: row.notes,
    pricePerPerson: row.pricePerPerson,
    priceCurrency: row.priceCurrency,
    updatedBy: firstNameOf(row.updatedByName),
    createdAt: row.createdAt,
    logged,
  };
  if (row.kind === "stay") {
    const nights = Math.round((Date.parse(row.endDay) - Date.parse(row.startDay)) / DAY_MS);
    return {
      ...shared,
      kind: "stay",
      name: row.name,
      ...placeOf(row.address),
      checkIn: { day: row.startDay, time: row.startTime },
      checkOut: { day: row.endDay, time: row.endTime },
      nights,
    };
  }
  const fromZone = row.fromZone ?? "";
  const toZone = row.toZone ?? "";
  const startTime = row.startTime ?? "00:00";
  const endTime = row.endTime ?? "00:00";
  const leaves = wallClockToInstant(row.startDay, startTime, fromZone);
  const lands = wallClockToInstant(row.endDay, endTime, toZone);
  return {
    ...shared,
    kind: "flight",
    airline: row.name,
    flightNumber: row.flightNumber ?? "",
    from: flightEnd(row.fromCode, row.fromName, fromZone, row.startDay, startTime),
    to: flightEnd(row.toCode, row.toName, toZone, row.endDay, endTime),
    durationMinutes: Math.round((lands.getTime() - leaves.getTime()) / 60_000),
  };
}

// The live costs of the trip that were logged from a booking, by booking id. When one booking
// has several, the newest wins. Member-gated like every read here; a stranger gets nothing.
async function loggedCosts(tripId: string, userId: string): Promise<Map<string, LoggedCost>> {
  const rows = await db
    .select({
      bookingId: cost.bookingId,
      costId: cost.id,
      amount: cost.amount,
      currency: cost.currency,
      guestName: tripMember.guestName,
      payerUserId: tripMember.userId,
      userName: user.name,
    })
    .from(cost)
    .innerJoin(tripMember, eq(tripMember.id, cost.paidBy))
    .leftJoin(user, eq(user.id, tripMember.userId))
    .where(
      and(
        eq(cost.tripId, tripId),
        isNull(cost.deletedAt),
        isNotNull(cost.bookingId),
        isMemberOf(tripId, userId),
      ),
    )
    .orderBy(desc(cost.createdAt), desc(cost.id));
  const map = new Map<string, LoggedCost>();
  for (const r of rows) {
    if (r.bookingId === null || map.has(r.bookingId)) continue;
    map.set(r.bookingId, {
      costId: r.costId,
      amount: r.amount,
      currency: r.currency,
      paidBy: {
        firstName: firstNameOf(r.userName ?? r.guestName ?? ""),
        isYou: r.payerUserId === userId,
      },
    });
  }
  return map;
}

// Every booking on the trip, earliest first. A person who is not in the trip gets an
// empty list.
export async function listBookingsForMember(
  tripId: string,
  userId: string,
): Promise<BookingView[]> {
  const [rows, logged] = await Promise.all([
    db
      .select({ ...columns, tripZone: trip.timeZone })
      .from(booking)
      .innerJoin(user, eq(user.id, booking.updatedBy))
      .innerJoin(trip, eq(trip.id, booking.tripId))
      .where(and(eq(booking.tripId, tripId), isMemberOf(tripId, userId))),
    loggedCosts(tripId, userId),
  ]);
  return sortBookings(rows.map((r) => toView(r, logged.get(r.id) ?? null)), rows[0]?.tripZone ?? "UTC");
}

// One booking, or null when it does not exist, belongs to another trip, or the person is not
// in this trip. The cases look the same on purpose.
export async function getBookingForMember(
  tripId: string,
  bookingId: string,
  userId: string,
): Promise<BookingView | null> {
  const [rows, logged] = await Promise.all([
    db
      .select(columns)
      .from(booking)
      .innerJoin(user, eq(user.id, booking.updatedBy))
      .where(
        and(eq(booking.id, bookingId), eq(booking.tripId, tripId), isMemberOf(tripId, userId)),
      )
      .limit(1),
    loggedCosts(tripId, userId),
  ]);
  return rows[0] ? toView(rows[0], logged.get(rows[0].id) ?? null) : null;
}

// The columns a kind of booking fills; the other kind's stay null (the table's checks agree).
function fields(input: BookingInput) {
  const end = (side: FlightEndInput | null) => ({
    code: side?.code ?? null,
    name: side?.name ?? null,
    zone: side?.zone ?? null,
  });
  const from = end(input.kind === "flight" ? input.from : null);
  const to = end(input.kind === "flight" ? input.to : null);
  return {
    kind: input.kind,
    name: input.name,
    flightNumber: input.kind === "flight" ? input.flightNumber : null,
    fromCode: from.code,
    toCode: to.code,
    fromName: from.name,
    toName: to.name,
    fromZone: from.zone,
    toZone: to.zone,
    startDay: input.startDay,
    startTime: input.startTime,
    endDay: input.endDay,
    endTime: input.endTime,
    address: input.kind === "stay" ? input.link : null,
    reference: input.reference,
    notes: input.notes,
    pricePerPerson: input.pricePerPerson,
  };
}

// The currency the price is saved in: the trip's own, read in the same statement. No price,
// no currency.
const currencyOf = (tripId: string, input: BookingInput) =>
  input.pricePerPerson === null
    ? sql<string | null>`null::text`
    : sql<string | null>`(select ${trip.currency} from ${trip} where ${trip.id} = ${tripId})`;

// Adds a booking, only if the person is in the trip. The insert reads the trip, so the price
// currency is the trip's. Returns the new id, or null when nothing was added.
export async function createBooking(
  tripId: string,
  userId: string,
  input: BookingInput,
  now: Date = new Date(),
): Promise<string | null> {
  const id = crypto.randomUUID();
  const f = fields(input);
  const inserted = await db
    .insert(booking)
    .select(
      db
        .select({
          id: sql<string>`${id}::text`.as("id"),
          tripId: sql<string>`${trip.id}`.as("trip_id"),
          kind: sql<string>`${f.kind}::text`.as("kind"),
          name: sql<string>`${f.name}::text`.as("name"),
          flightNumber: sql<string | null>`${f.flightNumber}::text`.as("flight_number"),
          fromCode: sql<string | null>`${f.fromCode}::text`.as("from_code"),
          toCode: sql<string | null>`${f.toCode}::text`.as("to_code"),
          fromName: sql<string | null>`${f.fromName}::text`.as("from_name"),
          toName: sql<string | null>`${f.toName}::text`.as("to_name"),
          fromZone: sql<string | null>`${f.fromZone}::text`.as("from_zone"),
          toZone: sql<string | null>`${f.toZone}::text`.as("to_zone"),
          startDay: sql<string>`${f.startDay}::date`.as("start_day"),
          startTime: sql<string | null>`${f.startTime}::text`.as("start_time"),
          endDay: sql<string>`${f.endDay}::date`.as("end_day"),
          endTime: sql<string | null>`${f.endTime}::text`.as("end_time"),
          address: sql<string | null>`${f.address}::text`.as("address"),
          reference: sql<string | null>`${f.reference}::text`.as("reference"),
          notes: sql<string | null>`${f.notes}::text`.as("notes"),
          pricePerPerson: sql<number | null>`${f.pricePerPerson}::integer`.as("price_per_person"),
          priceCurrency: sql<string | null>`${
            f.pricePerPerson === null ? sql`null::text` : sql`${trip.currency}`
          }`.as("price_currency"),
          createdBy: sql<string>`${userId}::text`.as("created_by"),
          updatedBy: sql<string>`${userId}::text`.as("updated_by"),
          createdAt: sql<Date>`now()`.as("created_at"),
          updatedAt: sql<Date>`now()`.as("updated_at"),
        })
        .from(trip)
        .where(and(eq(trip.id, tripId), isMemberOf(tripId, userId), planOpen(tripId, now))),
    )
    .returning({ id: booking.id });
  return inserted[0]?.id ?? null;
}

// Edits a booking, for any member, and records who did it. The kind must match the saved
// booking, so a flight's input never rewrites a stay. Returns true only when a row changed.
export async function updateBooking(
  tripId: string,
  bookingId: string,
  userId: string,
  input: BookingInput,
  now: Date = new Date(),
): Promise<boolean> {
  const updated = await db
    .update(booking)
    .set({ ...fields(input), priceCurrency: currencyOf(tripId, input), updatedBy: userId })
    .where(
      and(
        eq(booking.id, bookingId),
        eq(booking.tripId, tripId),
        eq(booking.kind, input.kind),
        isMemberOf(tripId, userId),
        planOpen(tripId, now),
      ),
    )
    .returning({ id: booking.id });
  return updated.length > 0;
}

// Deletes a booking, for any member. What was logged from it goes to the cost trash in the same
// transaction, first, because deleting the booking clears the link. A trashed cost can be put
// back, and it keeps its own "updated" time: trashing is not an edit. Returns true only when a
// booking went, so repeating it is harmless.
export async function deleteBooking(
  tripId: string,
  bookingId: string,
  userId: string,
  now: Date = new Date(),
): Promise<boolean> {
  const [, deleted] = await db.batch([
    db
      .update(cost)
      .set({ deletedAt: sql`now()`, deletedBy: userId, updatedAt: sql`${cost.updatedAt}` })
      .where(
        and(
          eq(cost.bookingId, bookingId),
          eq(cost.tripId, tripId),
          isNull(cost.deletedAt),
          isMemberOf(tripId, userId),
          // The same moment as the delete below, so a refused delete never trashes the cost.
          planOpen(tripId, now),
        ),
      ),
    db
      .delete(booking)
      .where(
        and(
          eq(booking.id, bookingId),
          eq(booking.tripId, tripId),
          isMemberOf(tripId, userId),
          planOpen(tripId, now),
        ),
      )
      .returning({ id: booking.id }),
  ]);
  return deleted.length > 0;
}
