import { getOptionalUser } from "@/lib/current-user";
import { privateHeaders } from "@/lib/image-response";
import { listCurrentTripIds } from "@/lib/trips";

// Who is signed in and which of their trips a phone may keep. The phone erases everything on
// this 401, so it is given only when nobody is signed in: a failing check throws, and that is
// a 500. No redirect, which a phone would treat as a failed request.
export async function GET() {
  const user = await getOptionalUser();
  if (!user) return Response.json({ signedIn: false }, { status: 401, headers: privateHeaders });
  const tripIds = await listCurrentTripIds(user.id, new Date());
  return Response.json({ personId: user.id, tripIds }, { headers: privateHeaders });
}
