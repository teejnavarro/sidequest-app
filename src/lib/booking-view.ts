// What a page or card gets back for a booking. Plain types: safe on client and server.
// bookings.ts (the privacy layer) is the only code that builds these from the database.

export type FlightEnd = {
  code: string | null; // null for an "Other airport"
  label: string; // "MNL", or the typed name for an Other airport
  place: string; // "Manila", or the zone's place name for an Other airport
  zone: string;
  day: string; // "YYYY-MM-DD", as typed
  time: string; // "HH:MM", as typed
};

// The cost a booking was logged as (SQ-017), while a live cost points at it.
export type LoggedCost = {
  costId: string;
  amount: number; // minor units of currency
  currency: string;
  paidBy: { firstName: string; isYou: boolean };
};

// What a booking says about the trip itself. The saved copy on a phone holds these and no more.
type Facts = {
  id: string;
  reference: string | null;
  notes: string | null;
};

export type FlightFacts = Facts & {
  kind: "flight";
  airline: string;
  flightNumber: string;
  from: FlightEnd;
  to: FlightEnd;
  durationMinutes: number;
};

export type StayFacts = Facts & {
  kind: "stay";
  name: string;
  link: string | null; // opens the place, usually in Google Maps
  address: string | null; // only on a booking saved before the link replaced it
  checkIn: { day: string; time: string | null };
  checkOut: { day: string; time: string | null };
  nights: number;
};

export type BookingFacts = FlightFacts | StayFacts;

type Shared = {
  pricePerPerson: number | null; // whole units of priceCurrency
  priceCurrency: string | null;
  updatedBy: string; // first name only
  createdAt: Date;
  logged: LoggedCost | null;
};

export type FlightView = FlightFacts & Shared;

export type StayView = StayFacts & Shared;

export type BookingView = FlightView | StayView;
