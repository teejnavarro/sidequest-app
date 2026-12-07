import { OTHER_AIRPORT } from "@/lib/airports";
import type { BookingErrors, BookingRaw } from "@/lib/booking-input";
import type { BookingView } from "@/lib/booking-view";

// What the booking form remembers between tries. Lives outside the "use server" file because
// such files may only export functions.
export type BookingFormValues = BookingRaw;

export type BookingFormState = {
  errors: BookingErrors & { form?: string };
  values: BookingFormValues;
};

export const emptyBookingValues: BookingFormValues = {
  kind: "flight",
  name: "",
  flightNumber: "",
  fromAirport: "",
  fromName: "",
  fromZone: "",
  toAirport: "",
  toName: "",
  toZone: "",
  startDay: "",
  startTime: "",
  endDay: "",
  endTime: "",
  address: "",
  reference: "",
  notes: "",
  pricePerPerson: "",
};

// The edit form starts from the saved booking.
export function valuesFromBooking(view: BookingView): BookingFormValues {
  const common = {
    reference: view.reference ?? "",
    notes: view.notes ?? "",
    pricePerPerson: view.pricePerPerson === null ? "" : String(view.pricePerPerson),
  };
  if (view.kind === "stay") {
    return {
      ...emptyBookingValues,
      ...common,
      kind: "stay",
      name: view.name,
      address: view.address ?? "",
      startDay: view.checkIn.day,
      startTime: view.checkIn.time ?? "",
      endDay: view.checkOut.day,
      endTime: view.checkOut.time ?? "",
    };
  }
  return {
    ...emptyBookingValues,
    ...common,
    kind: "flight",
    name: view.airline,
    flightNumber: view.flightNumber,
    fromAirport: view.from.code ?? OTHER_AIRPORT,
    fromName: view.from.code ? "" : view.from.label,
    fromZone: view.from.zone,
    toAirport: view.to.code ?? OTHER_AIRPORT,
    toName: view.to.code ? "" : view.to.label,
    toZone: view.to.zone,
    startDay: view.from.day,
    startTime: view.from.time,
    endDay: view.to.day,
    endTime: view.to.time,
  };
}
