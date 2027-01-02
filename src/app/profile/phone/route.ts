import { getOptionalUser } from "@/lib/current-user";
import { privateHeaders } from "@/lib/image-response";
import { readPhone } from "@/lib/push-address";
import { forgetPhone, savePhone } from "@/lib/push-phones";

// Registers (POST) and forgets (DELETE) the phone that is asking. A route and not a Server
// Action: Next.js runs a page's actions one at a time, so a hung one would hold up signing out.

const answer = (status: number) => new Response(null, { status, headers: privateHeaders });

// The signed-in person and the JSON they sent, or the answer that refuses the request.
// Only a JSON request is read: another site can't send one without asking first.
async function read(request: Request): Promise<{ userId: string; body: unknown } | Response> {
  const user = await getOptionalUser(); // never trust the client: re-check the session
  if (!user) return answer(401);
  if (request.headers.get("content-type")?.split(";")[0]?.trim() !== "application/json") return answer(400);
  const body: unknown = await request.json().catch(() => null);
  return { userId: user.id, body };
}

export async function POST(request: Request): Promise<Response> {
  const asked = await read(request);
  if (asked instanceof Response) return asked;
  const phone = readPhone(asked.body);
  if (!phone) return answer(400);
  await savePhone(asked.userId, phone);
  return answer(204);
}

export async function DELETE(request: Request): Promise<Response> {
  const asked = await read(request);
  if (asked instanceof Response) return asked;
  const address = (asked.body as { address?: unknown } | null)?.address;
  if (typeof address !== "string") return answer(400);
  await forgetPhone(asked.userId, address);
  return answer(204);
}
