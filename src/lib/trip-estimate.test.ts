import { describe, expect, it } from "vitest";
import { tripEstimate } from "./trip-estimate";

const idea = (costPerPerson: number | null, costCurrency: string | null = "PHP") => ({
  ideaId: "idea",
  costPerPerson,
  costCurrency: costPerPerson === null ? null : costCurrency,
});
const booking = (pricePerPerson: number | null, priceCurrency: string | null = "PHP") => ({
  pricePerPerson,
  priceCurrency: pricePerPerson === null ? null : priceCurrency,
});
const newItem = { ideaId: null, costPerPerson: null, costCurrency: null };

describe("tripEstimate", () => {
  it("adds scheduled ideas' and bookings' prices per person, counts what has no price, and ignores new items", () => {
    expect(
      tripEstimate({
        currency: "PHP",
        schedule: [idea(1500), idea(700), newItem, idea(null), idea(900)],
        bookings: [booking(3500), booking(null), booking(4200)],
      }),
    ).toEqual({
      total: 10800,
      fromBookings: 7700,
      bookingCount: 2,
      fromSchedule: 3100,
      scheduleCount: 3,
      unpriced: 2, // one idea and one booking; the new item can't carry a price
    });
  });

  it("leaves a price in another currency out of the total and out of the no-price count", () => {
    expect(
      tripEstimate({
        currency: "PHP",
        schedule: [idea(500), idea(250000, "VND")],
        bookings: [booking(1000), booking(80, "USD")],
      }),
    ).toEqual({ total: 1500, fromBookings: 1000, bookingCount: 1, fromSchedule: 500, scheduleCount: 1, unpriced: 0 });
  });
});
