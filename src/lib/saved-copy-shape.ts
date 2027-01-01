import { faceColorIndex } from "@/components/face-color";
import type { BookingFacts, FlightEnd } from "@/lib/booking-view";
import { firstNameOf } from "@/lib/display-name";
import type { PaymentAccountView } from "@/lib/payments";
import type { ScheduleListItem } from "@/lib/schedule";
import type { TripSummary } from "@/lib/trips";

// What a phone keeps of a trip for when there is no internet: these fields and nothing else.
// Each one is picked by name, so a field added to a database row never travels along. Safe for
// the browser: the imports from server files are types only.

export const SAVED_FORMAT = 1;

export type SavedItem = {
  id: string;
  name: string;
  ideaType: string | null;
  fromIdea: boolean;
  notes: string | null;
  day: string;
  slot: string;
  time: string | null;
  lastChangedBy: string; // first name only
};

// An account that can't be unlocked has its kind and null everywhere else.
type Account<Qr> = {
  kind: "gcash" | "maya" | "bank";
  bankName: string | null;
  accountName: string | null;
  number: string | null;
  qr: Qr | null;
};

type Trip<Qr> = {
  id: string;
  name: string;
  destination: string | null;
  startDate: string;
  endDate: string;
  timeZone: string;
  schedule: SavedItem[];
  bookings: BookingFacts[];
  friends: { firstName: string; color: number; accounts: Account<Qr>[] }[];
};

export type SavedTrip = Trip<string>; // qr is the picture's address
export type StoredTrip = Trip<ArrayBuffer>; // qr is the picture itself
export type SavedAccount = Account<string>;
export type StoredAccount = Account<ArrayBuffer>;
export type SavedCopyAnswer = { format: number; personId: string; trip: SavedTrip };

const pickItem = (item: Omit<SavedItem, "lastChangedBy">, lastChangedBy: string): SavedItem => ({
  id: item.id,
  name: item.name,
  ideaType: item.ideaType,
  fromIdea: item.fromIdea,
  notes: item.notes,
  day: item.day,
  slot: item.slot,
  time: item.time,
  lastChangedBy,
});

const pickEnd = (end: FlightEnd): FlightEnd => ({
  code: end.code,
  label: end.label,
  place: end.place,
  zone: end.zone,
  day: end.day,
  time: end.time,
});

function pickBooking(booking: BookingFacts): BookingFacts {
  if (booking.kind === "flight") {
    return {
      id: booking.id,
      kind: "flight",
      airline: booking.airline,
      flightNumber: booking.flightNumber,
      from: pickEnd(booking.from),
      to: pickEnd(booking.to),
      durationMinutes: booking.durationMinutes,
      reference: booking.reference,
      notes: booking.notes,
    };
  }
  return {
    id: booking.id,
    kind: "stay",
    name: booking.name,
    checkIn: { day: booking.checkIn.day, time: booking.checkIn.time },
    checkOut: { day: booking.checkOut.day, time: booking.checkOut.time },
    nights: booking.nights,
    address: booking.address,
    link: booking.link,
    reference: booking.reference,
    notes: booking.notes,
  };
}

const pickTrip = (trip: Omit<Trip<unknown>, "schedule" | "bookings" | "friends">) => ({
  id: trip.id,
  name: trip.name,
  destination: trip.destination,
  startDate: trip.startDate,
  endDate: trip.endDate,
  timeZone: trip.timeZone,
});

function pickAccount(account: PaymentAccountView): SavedAccount {
  if (account.unreadable) {
    return { kind: account.kind, bankName: null, accountName: null, number: null, qr: null };
  }
  return {
    kind: account.kind,
    bankName: account.bankName,
    accountName: account.accountName,
    number: account.number,
    qr: account.hasQr ? `/profile/payment-details/${account.id}/qr` : null,
  };
}

export function buildSavedTrip({
  trip,
  schedule,
  bookings,
  friends,
}: {
  trip: TripSummary;
  schedule: ScheduleListItem[];
  bookings: BookingFacts[];
  friends: { userId: string; name: string; accounts: PaymentAccountView[] }[];
}): SavedTrip {
  return {
    ...pickTrip(trip),
    schedule: schedule.map((item) => pickItem(item, item.updatedBy.firstName)),
    bookings: bookings.map(pickBooking),
    friends: friends.map((friend) => ({
      firstName: firstNameOf(friend.name),
      color: faceColorIndex(friend.userId),
      accounts: friend.accounts.map(pickAccount),
    })),
  };
}

// The trip as the phone stores it, with each picture in place of its address.
export function toStoredTrip(trip: SavedTrip, qrs: Map<string, ArrayBuffer | null>): StoredTrip {
  return {
    ...pickTrip(trip),
    schedule: trip.schedule.map((item) => pickItem(item, item.lastChangedBy)),
    bookings: trip.bookings.map(pickBooking),
    friends: trip.friends.map((friend) => ({
      firstName: friend.firstName,
      color: friend.color,
      accounts: friend.accounts.map((account) => ({
        kind: account.kind,
        bankName: account.bankName,
        accountName: account.accountName,
        number: account.number,
        qr: account.qr === null ? null : (qrs.get(account.qr) ?? null),
      })),
    })),
  };
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;
const isList = (value: unknown, test: (entry: Record<string, unknown>) => boolean) =>
  Array.isArray(value) && value.every((entry) => isObject(entry) && test(entry));

// The copy the route answered with, or null for another format or shape.
export function readAnswer(value: unknown): SavedCopyAnswer | null {
  if (!isObject(value) || value.format !== SAVED_FORMAT || typeof value.personId !== "string") return null;
  const { trip } = value;
  if (!isObject(trip)) return null;
  const whole =
    ["id", "name", "startDate", "endDate", "timeZone"].every((key) => typeof trip[key] === "string") &&
    isList(trip.schedule, (item) => typeof item.id === "string") &&
    isList(trip.bookings, (booking) =>
      booking.kind === "flight"
        ? isObject(booking.from) && isObject(booking.to)
        : booking.kind === "stay" && isObject(booking.checkIn) && isObject(booking.checkOut),
    ) &&
    isList(trip.friends, (friend) =>
      isList(friend.accounts, (account) => account.qr === null || typeof account.qr === "string"),
    );
  return whole ? (value as unknown as SavedCopyAnswer) : null;
}
