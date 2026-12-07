import { describe, expect, it } from "vitest";
import { validateBookingInput } from "@/lib/booking-input";
import { dayAfter } from "@/lib/trip-dates";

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

describe("booking days stay inside the trip (P10)", () => {
  it("dayAfter steps over a month end", () => {
    expect(dayAfter("2027-03-31")).toBe("2027-04-01");
  });

  it("refuses a day before the trip", () => {
    const result = validateBookingInput({ ...flight, startDay: "2027-03-11", endDay: "2027-03-11" }, trip);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.startDay).toContain("during the trip");
  });

  it("refuses a leaving day after the trip", () => {
    const result = validateBookingInput({ ...stay, startDay: "2027-03-16", endDay: "2027-03-17" }, trip);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.startDay).toContain("during the trip");
  });

  it("saves a flight that lands the day after the last day", () => {
    const result = validateBookingInput(
      { ...flight, startDay: "2027-03-15", startTime: "23:00", endDay: "2027-03-16", endTime: "02:00" },
      trip,
    );
    expect(result.ok).toBe(true);
  });

  it("refuses a flight that lands two days after the last day", () => {
    const result = validateBookingInput(
      { ...flight, startDay: "2027-03-15", startTime: "23:00", endDay: "2027-03-17", endTime: "02:00" },
      trip,
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.endDay).toContain("or the day after");
  });

  it("refuses a stay that checks out after the last day", () => {
    const result = validateBookingInput({ ...stay, endDay: "2027-03-16" }, trip);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.endDay).toContain("during the trip");
  });

  it("saves a stay on trip days", () => {
    expect(validateBookingInput(stay, trip).ok).toBe(true);
  });
});
