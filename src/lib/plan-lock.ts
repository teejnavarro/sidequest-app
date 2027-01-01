import { isTripOverAt } from "@/lib/trip-dates";
import { getTripForMember } from "@/lib/trips";

// Asked only after a refused change, to choose its words. False for a stranger, who is never
// told that a trip is over.
export async function isPlanLocked(tripId: string, userId: string): Promise<boolean> {
  const trip = await getTripForMember(tripId, userId);
  return trip !== null && isTripOverAt(trip, new Date());
}
