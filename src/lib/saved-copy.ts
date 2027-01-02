import "server-only";
import type { StayFacts } from "@/lib/booking-view";
import { listBookingsForMember } from "@/lib/bookings";
import { isShortMapsLink, placeWords } from "@/lib/map-embed";
import { listPaymentAccountsForViewer } from "@/lib/payments";
import { buildSavedTrip, SAVED_FORMAT, type SavedCopyAnswer } from "@/lib/saved-copy-shape";
import { listScheduleForMember } from "@/lib/schedule";
import { fullMapsLink } from "@/lib/short-map-link";
import { getTripForMember, listTripMembers } from "@/lib/trips";

// A stay's address to read with no map: the typed one, else the words in its Google Maps link.
async function addressOf(stay: StayFacts): Promise<string | null> {
  if (stay.address !== null || stay.link === null) return stay.address;
  const full = isShortMapsLink(stay.link) ? await fullMapsLink(stay.link) : stay.link;
  return full && placeWords(full);
}

// The copy of a trip a phone may keep, for a person who is in it now; else null. Everything
// comes through the privacy layer, which checks membership in its own queries.
export async function loadSavedCopy(tripId: string, userId: string): Promise<SavedCopyAnswer | null> {
  const trip = await getTripForMember(tripId, userId);
  if (!trip) return null;
  const [schedule, bookings, members] = await Promise.all([
    listScheduleForMember(tripId, userId),
    listBookingsForMember(tripId, userId),
    listTripMembers(tripId, userId),
  ]);
  // Guests have no account, so nothing to be paid to.
  const friends = await Promise.all(
    members
      .filter((person) => !person.isGuest && person.id !== userId)
      .map(async (person) => ({
        userId: person.id,
        name: person.name,
        accounts: await listPaymentAccountsForViewer(person.id, userId),
      })),
  );
  const placed = await Promise.all(
    bookings.map(async (booking) =>
      booking.kind === "stay" ? { ...booking, address: await addressOf(booking) } : booking,
    ),
  );
  return {
    format: SAVED_FORMAT,
    personId: userId,
    trip: buildSavedTrip({ trip, schedule, bookings: placed, friends }),
  };
}
