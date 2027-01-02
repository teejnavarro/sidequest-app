import { getCurrentUser } from "@/lib/current-user";
import { notFoundResponse, privateHeaders } from "@/lib/image-response";
import { loadSavedCopy } from "@/lib/saved-copy";

// The copy of one trip for a phone to keep. Anyone not in the trip now gets the same "not
// found" as for a missing trip.
export async function GET(_request: Request, { params }: { params: Promise<{ tripId: string }> }) {
  const { tripId } = await params;
  const user = await getCurrentUser();
  const copy = await loadSavedCopy(tripId, user.id);
  return copy ? Response.json(copy, { headers: privateHeaders }) : notFoundResponse();
}
