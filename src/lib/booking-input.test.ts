import { describe, expect, it } from "vitest";
import { validateBookingInput } from "@/lib/booking-input";
import { placeOf } from "@/lib/web-link";

const trip = { startDate: "2027-03-12", endDate: "2027-03-15" };

const flight = {
  kind: "flight",
  name: "Cebu Pacific",
  flightNumber: "5J 5741",
  fromAirport: "MNL",
  toAirport: "IAO",
  startDay: "2027-03-12",
  startTime: "08:15",
  endDay: "2027-03-12",
  endTime: "10:30",
};
const stay = {
  kind: "stay",
  name: "Cottage",
  startDay: "2027-03-12",
  endDay: "2027-03-15",
};

const errorsOf = (raw: Record<string, unknown>) => {
  const result = validateBookingInput(raw, trip);
  if (result.ok) throw new Error("expected the booking to be refused");
  return result.errors;
};

describe("a flight's details and times (P3)", () => {
  it("refuses a flight with nothing filled in, naming each missing box", () => {
    expect(errorsOf({ kind: "flight" })).toEqual({
      name: "Enter the airline.",
      flightNumber: "Enter the flight number, like 5J 5741.",
      fromAirport: "Pick where it leaves from.",
      toAirport: "Pick where it lands.",
      startDay: "Pick the day it leaves.",
      endDay: "Pick the day it lands.",
      startTime: "Enter a time, like 08:15.",
      endTime: "Enter a time, like 08:15.",
    });
  });

  it("refuses an Other airport with no name or time zone", () => {
    const errors = errorsOf({ ...flight, toAirport: "other", toName: " ", toZone: "Mars/Base" });
    expect(errors.toName).toBe("Type the airport's name.");
    expect(errors.toZone).toBe("Pick its time zone.");
  });

  it("refuses a flight that lands before it leaves once each time is read in its own zone", () => {
    // 09:00 in Ho Chi Minh City is 10:00 in Manila, so landing at 09:30 Manila time is earlier,
    // even though 09:30 looks later than 09:00 on the ticket.
    const errors = errorsOf({ ...flight, fromAirport: "SGN", toAirport: "MNL", startTime: "09:00", endTime: "09:30" });
    expect(errors).toEqual({ endTime: "It lands before it leaves. Check the times and days." });
  });

  it("saves MNL 08:15 to SGN 09:55 on the same day, times kept as typed with each airport's zone", () => {
    const result = validateBookingInput(
      { ...flight, flightNumber: " 5j  5741 ", toAirport: "SGN", startTime: "08:15", endTime: "09:55" },
      trip,
    );
    expect(result).toEqual({
      ok: true,
      value: {
        kind: "flight",
        name: "Cebu Pacific",
        flightNumber: "5J 5741",
        from: { code: "MNL", name: null, zone: "Asia/Manila" },
        to: { code: "SGN", name: null, zone: "Asia/Ho_Chi_Minh" },
        startDay: "2027-03-12",
        startTime: "08:15",
        endDay: "2027-03-12",
        endTime: "09:55",
        reference: null,
        notes: null,
        pricePerPerson: null,
      },
    });
  });
});

describe("price per person (P7)", () => {
  const priceOf = (pricePerPerson: string) => {
    const result = validateBookingInput({ ...stay, pricePerPerson }, trip);
    return result.ok ? result.value.pricePerPerson : result.errors.pricePerPerson;
  };

  it("is optional", () => {
    expect(priceOf("")).toBeNull();
    expect(priceOf("  ")).toBeNull();
  });

  it("accepts a whole amount typed with commas", () => {
    expect(priceOf("4,800")).toBe(4800);
  });

  it("refuses a decimal amount", () => {
    expect(priceOf("4800.50")).toBe("Enter a whole amount, like 4,800.");
  });
});

describe("booking days stay inside the trip (P10)", () => {
  const duringTrip = "Pick a day during the trip (Mar 12–15, 2027).";

  it("refuses a day before the trip", () => {
    const errors = errorsOf({ ...flight, startDay: "2027-03-11", endDay: "2027-03-11" });
    expect(errors.startDay).toBe(duringTrip);
  });

  it("refuses a check-in day after the trip", () => {
    const errors = errorsOf({ ...stay, startDay: "2027-03-16", endDay: "2027-03-17" });
    expect(errors.startDay).toBe(duringTrip);
  });

  it("saves a flight that lands the day after the last day", () => {
    const result = validateBookingInput(
      { ...flight, startDay: "2027-03-15", startTime: "23:00", endDay: "2027-03-16", endTime: "02:00" },
      trip,
    );
    expect(result.ok).toBe(true);
  });

  it("saves a red-eye home that lands in the next month", () => {
    const result = validateBookingInput(
      { ...flight, startDay: "2027-03-31", startTime: "23:00", endDay: "2027-04-01", endTime: "02:00" },
      { startDate: "2027-03-28", endDate: "2027-03-31" },
    );
    expect(result.ok).toBe(true);
  });

  it("refuses a flight that lands two days after the last day", () => {
    const errors = errorsOf({ ...flight, startDay: "2027-03-15", startTime: "23:00", endDay: "2027-03-17", endTime: "02:00" });
    expect(errors.endDay).toBe("Pick a day during the trip or the day after (Mar 12–16, 2027).");
  });

  it("refuses a stay that checks out after the last day", () => {
    const errors = errorsOf({ ...stay, endDay: "2027-03-16" });
    expect(errors.endDay).toBe(duringTrip);
  });

  it("saves a stay on trip days", () => {
    expect(validateBookingInput(stay, trip).ok).toBe(true);
  });
});

describe("a stay's Google Maps link", () => {
  it("saves a web link and refuses anything else", () => {
    const link = "https://maps.app.goo.gl/abc";
    expect(validateBookingInput({ ...stay, link }, trip)).toMatchObject({ ok: true, value: { link } });
    for (const bad of ["Tourism Rd, General Luna", "javascript:alert(1)"]) {
      expect(errorsOf({ ...stay, link: bad })).toEqual({ link: "Paste a full link, starting with https://" });
    }
  });

  it("can still save a booking whose place was typed as an address before", () => {
    const longest = "Đường Nguyễn Huệ, ".repeat(12).slice(0, 200);
    const { link, address } = placeOf(longest);
    expect(address).toBe(longest);
    expect(validateBookingInput({ ...stay, link }, trip)).toMatchObject({ ok: true, value: { link } });
  });
});
