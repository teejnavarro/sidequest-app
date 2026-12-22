import { isBlankLooking } from "@/lib/display-name";
import { OTHER_AIRPORT, airportByCode } from "@/lib/airports";
import { COST_MAX } from "@/lib/idea-input";
import { dayAfter, formatTripRange, isCalendarDay } from "@/lib/trip-dates";
import { TIME_ZONES } from "@/lib/trip-options";
import { readLink } from "@/lib/web-link";
import { wallClockToInstant } from "@/lib/zoned-time";

// What the booking form holds: everything is text.
export type BookingRaw = {
  kind: string;
  name: string;
  flightNumber: string;
  fromAirport: string; // an airport code, or "other"
  fromName: string;
  fromZone: string;
  toAirport: string;
  toName: string;
  toZone: string;
  startDay: string;
  startTime: string;
  endDay: string;
  endTime: string;
  link: string;
  reference: string;
  notes: string;
  pricePerPerson: string;
};

export type BookingField = keyof BookingRaw;
export type BookingErrors = Partial<Record<BookingField, string>>;

// One end of a flight: a list airport (code + its zone, no name) or an Other airport
// (typed name + picked zone, no code).
export type FlightEndInput = { code: string | null; name: string | null; zone: string };

type Common = {
  name: string;
  startDay: string;
  startTime: string | null;
  endDay: string;
  endTime: string | null;
  reference: string | null;
  notes: string | null;
  pricePerPerson: number | null; // whole units of the trip's currency
};

export type BookingInput =
  | (Common & {
      kind: "flight";
      flightNumber: string;
      from: FlightEndInput;
      to: FlightEndInput;
      startTime: string;
      endTime: string;
    })
  | (Common & { kind: "stay"; link: string | null });

export type BookingInputResult =
  | { ok: true; value: BookingInput }
  | { ok: false; errors: BookingErrors };

const NAME_MAX = { flight: 60, stay: 80 };
const AIRPORT_NAME_MAX = 60;
// Roomy: an old typed address becomes a search link, and accents grow a lot in a link.
const LINK_MAX = 2000;
const REFERENCE_MAX = 40;
const NOTES_MAX = 300;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

const text = (value: unknown) => (typeof value === "string" ? value : "");
const length = (value: string) => Array.from(value).length;
const tidy = (value: string) => value.trim().replace(/\s+/g, " ");

// Text with line breaks kept; blank means none.
function multiline(value: string): string | null {
  const kept = value.replace(/\r\n/g, "\n").trim();
  return isBlankLooking(kept) ? null : kept;
}

export function validateBookingInput(
  raw: Record<string, unknown>,
  trip: { startDate: string; endDate: string },
): BookingInputResult {
  const errors: BookingErrors = {};
  const isStay = text(raw.kind) === "stay";

  const name = tidy(text(raw.name));
  const nameMax = isStay ? NAME_MAX.stay : NAME_MAX.flight;
  if (isBlankLooking(name)) {
    errors.name = isStay ? "Enter the name of the place." : "Enter the airline.";
  } else if (length(name) > nameMax) {
    errors.name = `Keep it to ${nameMax} characters or fewer.`;
  }

  const startDay = text(raw.startDay);
  const endDay = text(raw.endDay);
  if (!isCalendarDay(startDay)) errors.startDay = isStay ? "Pick the check-in day." : "Pick the day it leaves.";
  if (!isCalendarDay(endDay)) errors.endDay = isStay ? "Pick the check-out day." : "Pick the day it lands.";

  // Days must fall in the trip; a flight may land the day after the last day (red-eye home).
  const inTrip = (day: string, last: string) => day >= trip.startDate && day <= last;
  if (isCalendarDay(startDay) && !inTrip(startDay, trip.endDate)) {
    errors.startDay = `Pick a day during the trip (${formatTripRange(trip.startDate, trip.endDate)}).`;
  }
  if (isCalendarDay(endDay)) {
    if (isStay && !inTrip(endDay, trip.endDate)) {
      errors.endDay = `Pick a day during the trip (${formatTripRange(trip.startDate, trip.endDate)}).`;
    } else if (!isStay && !inTrip(endDay, dayAfter(trip.endDate))) {
      errors.endDay = `Pick a day during the trip or the day after (${formatTripRange(trip.startDate, dayAfter(trip.endDate))}).`;
    }
  }

  // Times: required for a flight, optional for a stay.
  const timeFor = (field: "startTime" | "endTime"): string | null => {
    const value = text(raw[field]).trim();
    if (value === "" && isStay) return null;
    if (TIME.test(value)) return value;
    errors[field] = "Enter a time, like 08:15.";
    return null;
  };
  const startTime = timeFor("startTime");
  const endTime = timeFor("endTime");

  const reference = tidy(text(raw.reference));
  const referenceOrNull = isBlankLooking(reference) ? null : reference;
  if (referenceOrNull !== null && length(referenceOrNull) > REFERENCE_MAX) {
    errors.reference = `Keep it to ${REFERENCE_MAX} characters or fewer.`;
  }

  const notes = multiline(text(raw.notes));
  if (notes !== null && length(notes) > NOTES_MAX) {
    errors.notes = `Keep it to ${NOTES_MAX} characters or fewer.`;
  }

  // Price: a whole amount. Spaces and commas are allowed while typing ("4,800").
  let pricePerPerson: number | null = null;
  const rawPrice = text(raw.pricePerPerson).replace(/[\s,]/g, "");
  if (rawPrice !== "") {
    if (/^\d{1,8}$/.test(rawPrice) && Number(rawPrice) <= COST_MAX) {
      pricePerPerson = Number(rawPrice);
    } else {
      errors.pricePerPerson = "Enter a whole amount, like 4,800.";
    }
  }

  if (isStay) {
    const linkBox = readLink(text(raw.link), LINK_MAX);
    if ("error" in linkBox) errors.link = linkBox.error;
    const link = "link" in linkBox ? linkBox.link : null;
    if (!errors.startDay && !errors.endDay && endDay <= startDay) {
      errors.endDay = "Check-out is before check-in.";
    }
    if (Object.keys(errors).length > 0) return { ok: false, errors };
    return {
      ok: true,
      value: {
        kind: "stay",
        name,
        link,
        startDay,
        startTime,
        endDay,
        endTime,
        reference: referenceOrNull,
        notes,
        pricePerPerson,
      },
    };
  }

  const flightNumber = tidy(text(raw.flightNumber)).toUpperCase();
  if (!/^[A-Z0-9 ]{2,10}$/.test(flightNumber)) {
    errors.flightNumber = "Enter the flight number, like 5J 5741.";
  }

  const end = (side: "from" | "to"): FlightEndInput | null => {
    const code = text(raw[`${side}Airport`]);
    const pickError = side === "from" ? "Pick where it leaves from." : "Pick where it lands.";
    if (code === OTHER_AIRPORT) {
      const typed = tidy(text(raw[`${side}Name`]));
      const zone = text(raw[`${side}Zone`]);
      let ok = true;
      if (isBlankLooking(typed)) {
        errors[`${side}Name`] = "Type the airport's name.";
        ok = false;
      } else if (length(typed) > AIRPORT_NAME_MAX) {
        errors[`${side}Name`] = `Keep it to ${AIRPORT_NAME_MAX} characters or fewer.`;
        ok = false;
      }
      if (!TIME_ZONES.some((option) => option.value === zone)) {
        errors[`${side}Zone`] = "Pick its time zone.";
        ok = false;
      }
      return ok ? { code: null, name: typed, zone } : null;
    }
    const airport = airportByCode(code);
    if (!airport) {
      errors[`${side}Airport`] = pickError;
      return null;
    }
    return { code: airport.code, name: null, zone: airport.zone };
  };
  const from = end("from");
  const to = end("to");

  // The landing moment must come after the leaving moment, each read in its own zone.
  if (from && to && startTime && endTime && !errors.startDay && !errors.endDay) {
    const leaves = wallClockToInstant(startDay, startTime, from.zone);
    const lands = wallClockToInstant(endDay, endTime, to.zone);
    if (lands.getTime() <= leaves.getTime()) {
      errors.endTime = "It lands before it leaves. Check the times and days.";
    }
  }

  if (Object.keys(errors).length > 0 || !from || !to || !startTime || !endTime) {
    return { ok: false, errors };
  }
  return {
    ok: true,
    value: {
      kind: "flight",
      name,
      flightNumber,
      from,
      to,
      startDay,
      startTime,
      endDay,
      endTime,
      reference: referenceOrNull,
      notes,
      pricePerPerson,
    },
  };
}
