import { describe, expect, it } from "vitest";
import { mergeDay, scheduleRowsFor } from "@/lib/booking-schedule";
import type { FlightEnd, FlightView, StayView } from "@/lib/booking-view";

const TRIP_ZONE = "Asia/Ho_Chi_Minh";
const TRIP_DAYS = ["2027-03-12", "2027-03-13", "2027-03-14", "2027-03-15"];

const shared = {
  reference: null,
  notes: null,
  pricePerPerson: null,
  priceCurrency: null,
  updatedBy: "Maya",
  createdAt: new Date("2027-01-01T00:00:00Z"),
  logged: null,
};

const end = (code: string, place: string, zone: string, day: string, time: string): FlightEnd => ({
  code,
  label: code,
  place,
  zone,
  day,
  time,
});

const flight = (id: string, from: FlightEnd, to: FlightEnd): FlightView => ({
  ...shared,
  id,
  kind: "flight",
  airline: "Cebu Pacific",
  flightNumber: "5J 5741",
  from,
  to,
  durationMinutes: 0,
});

const stay = (id: string, checkIn: StayView["checkIn"], checkOut: StayView["checkOut"]): StayView => ({
  ...shared,
  id,
  kind: "stay",
  name: "Lagoon View Cottages",
  link: "https://maps.app.goo.gl/abc",
  address: null,
  checkIn,
  checkOut,
  nights: 0,
});

// MNL 10:00 is 09:00 on the trip's (Ho Chi Minh City) clock.
const arrival = flight(
  "arrive",
  end("MNL", "Manila", "Asia/Manila", "2027-03-12", "10:00"),
  end("SGN", "Ho Chi Minh City", "Asia/Ho_Chi_Minh", "2027-03-12", "11:00"),
);
const overnight = flight(
  "overnight",
  end("SGN", "Ho Chi Minh City", "Asia/Ho_Chi_Minh", "2027-03-13", "23:30"),
  end("NRT", "Tokyo", "Asia/Tokyo", "2027-03-14", "07:00"),
);
const redEyeHome = flight(
  "home",
  end("SGN", "Ho Chi Minh City", "Asia/Ho_Chi_Minh", "2027-03-15", "23:00"),
  end("MNL", "Manila", "Asia/Manila", "2027-03-16", "03:00"),
);
const cottage = stay("cottage", { day: "2027-03-12", time: "14:00" }, { day: "2027-03-15", time: null });
const later = stay("later", { day: "2027-03-20", time: null }, { day: "2027-03-22", time: null });

const item = (name: string, slot: string, time: string | null = null) => ({
  name,
  slot,
  time,
  createdAt: new Date("2027-01-01T00:00:00Z"),
});

describe("bookings on the schedule (P5)", () => {
  it("puts flights on their leaving and landing days, stays on check-in and check-out, and nothing off the trip days", () => {
    const rows = scheduleRowsFor([arrival, overnight, redEyeHome, cottage, later], TRIP_ZONE, TRIP_DAYS);
    expect(rows.map((row) => [row.bookingId, row.day, row.when, row.title])).toEqual([
      ["arrive", "2027-03-12", "10:00", "Flight to Ho Chi Minh City"],
      ["overnight", "2027-03-13", "23:30", "Flight to Tokyo"],
      ["overnight", "2027-03-14", "07:00", "Land in Tokyo"],
      ["home", "2027-03-15", "23:00", "Flight to Manila"],
      ["cottage", "2027-03-12", "14:00", "Check in at Lagoon View Cottages"],
      ["cottage", "2027-03-15", "Check-out", "Check out of Lagoon View Cottages"],
    ]);
    expect(rows[0].detail).toBe("5J 5741 · leaves 10:00 Manila time, lands 11:00 Ho Chi Minh City time");
  });

  it("orders a day's items and booking rows by the trip's clock, not the airport's", () => {
    const rows = scheduleRowsFor([arrival, cottage], TRIP_ZONE, TRIP_DAYS).filter((row) => row.day === "2027-03-12");
    const day = mergeDay(
      [item("Coffee", "time", "09:30"), item("Market", "afternoon"), item("Breakfast", "morning"), item("Dinner", "evening")],
      rows,
    );
    expect(day.map((entry) => (entry.type === "item" ? entry.item.name : entry.row.title))).toEqual([
      "Breakfast",
      "Flight to Ho Chi Minh City", // 09:00 on the trip clock
      "Coffee",
      "Market",
      "Check in at Lagoon View Cottages", // 14:00
      "Dinner",
    ]);
  });
});
