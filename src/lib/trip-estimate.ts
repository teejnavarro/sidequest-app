// The plan's cost per person (SQ-012): scheduled ideas' prices plus bookings' prices, in the
// trip currency, in whole units. Worked out on each visit; nothing is stored.

export type TripEstimate = {
  total: number; // whole units of the trip currency, per person
  fromBookings: number;
  bookingCount: number; // priced bookings counted
  fromSchedule: number;
  scheduleCount: number; // priced idea items counted
  unpriced: number; // idea items and bookings with no price
};

export function tripEstimate(args: {
  currency: string;
  schedule: { ideaId: string | null; costPerPerson: number | null; costCurrency: string | null }[];
  bookings: { pricePerPerson: number | null; priceCurrency: string | null }[];
}): TripEstimate {
  const { currency } = args;
  const out: TripEstimate = {
    total: 0,
    fromBookings: 0,
    bookingCount: 0,
    fromSchedule: 0,
    scheduleCount: 0,
    unpriced: 0,
  };
  // A new schedule item (no idea) cannot carry a price, so it is not counted at all. A price in
  // another currency is left out of the total and of `unpriced`.
  for (const item of args.schedule) {
    if (item.ideaId === null) continue;
    if (item.costPerPerson === null) out.unpriced += 1;
    else if (item.costCurrency === currency) {
      out.fromSchedule += item.costPerPerson;
      out.scheduleCount += 1;
    }
  }
  for (const b of args.bookings) {
    if (b.pricePerPerson === null) out.unpriced += 1;
    else if (b.priceCurrency === currency) {
      out.fromBookings += b.pricePerPerson;
      out.bookingCount += 1;
    }
  }
  out.total = out.fromBookings + out.fromSchedule;
  return out;
}
