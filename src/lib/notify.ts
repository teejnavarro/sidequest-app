import "server-only";
import { and, eq, exists, isNull, lte, ne, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { generateRequestDetails, getVapidHeaders } from "web-push";
import { user } from "@/db/auth-schema";
import {
  booking,
  cost,
  costShare,
  idea,
  notifySetting,
  notifyThrottle,
  payment,
  pushPhone,
  trip,
  tripMember,
} from "@/db/trip-schema";
import { db } from "@/lib/db";
import { isMemberOf } from "@/lib/ideas";
import { NOTIFY_KINDS } from "@/lib/notify-kinds";
import type { NotifyEvent } from "@/lib/notify-later";
import { messageFor, type MessageFacts } from "@/lib/notify-message";

// The only sender. Who hears about a change is decided inside one query. A log line here is a
// fixed code and nothing else: never an address, a name, an id or an error.

const WAIT_MS = 5_000;
const KEEP_SECONDS = 86_400; // a phone that was off for over a day isn't flooded
const LIMIT_MS = 30 * 60_000;

type Vapid = { subject: string; publicKey: string; privateKey: string };

// Read when sending, not when the file loads. Null when missing or broken.
function settings(): Vapid | null {
  const subject = process.env.VAPID_SUBJECT;
  const publicKey = process.env.VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  if (!subject || !publicKey || !privateKey) return null;
  try {
    // Throws for a subject or key the library can't use.
    getVapidHeaders("https://fcm.googleapis.com", subject, publicKey, privateKey, "aes128gcm");
  } catch {
    return null;
  }
  return { subject, publicKey, privateKey };
}

// The phones of the people to tell, each row with the words' facts. The change's own thing must
// be in this trip, or there is no row.
async function recipients(event: NotifyEvent) {
  const { tripId, actorId, kind } = event;
  const actor = alias(user, "actor");
  const byDefault = NOTIFY_KINDS.find((entry) => entry.kind === kind)!.byDefault;
  const none = sql<string | null>`null`;

  const select = (subject: { name?: unknown; bookingKind?: unknown; flightNumber?: unknown }) =>
    db
      .select({
        phoneId: pushPhone.id,
        address: pushPhone.address,
        p256dh: pushPhone.p256dh,
        auth: pushPhone.auth,
        tripName: trip.name,
        actorName: actor.name,
        name: (subject.name ?? none) as typeof none,
        bookingKind: (subject.bookingKind ?? none) as typeof none,
        flightNumber: (subject.flightNumber ?? none) as typeof none,
      })
      .from(pushPhone)
      .innerJoin(tripMember, and(eq(tripMember.userId, pushPhone.userId), eq(tripMember.tripId, tripId)))
      .innerJoin(trip, eq(trip.id, tripMember.tripId))
      .innerJoin(actor, eq(actor.id, actorId))
      .leftJoin(notifySetting, eq(notifySetting.userId, pushPhone.userId))
      .$dynamic();

  const toTell = and(
    isNull(tripMember.leftAt),
    eq(tripMember.muted, false),
    ne(tripMember.userId, actorId),
    isMemberOf(tripId, actorId),
    sql`coalesce(${notifySetting[kind]}, ${byDefault}::boolean)`,
  );

  switch (event.kind) {
    case "costs":
      return select({ name: cost.description })
        .innerJoin(
          cost,
          and(eq(cost.id, event.costId), eq(cost.tripId, tripId), isNull(cost.deletedAt)),
        )
        .where(
          and(
            toTell,
            or(
              eq(cost.paidBy, tripMember.id),
              exists(
                db
                  .select({ one: costShare.spotId })
                  .from(costShare)
                  .where(and(eq(costShare.costId, cost.id), eq(costShare.spotId, tripMember.id))),
              ),
            ),
          ),
        );
    case "payments":
      return select({})
        .innerJoin(payment, and(eq(payment.id, event.paymentId), eq(payment.tripId, tripId)))
        .where(and(toTell, or(eq(payment.fromSpot, tripMember.id), eq(payment.toSpot, tripMember.id))));
    case "bookings":
      return select({ name: booking.name, bookingKind: booking.kind, flightNumber: booking.flightNumber })
        .innerJoin(booking, and(eq(booking.id, event.bookingId), eq(booking.tripId, tripId)))
        .where(toTell);
    case "ideas":
    case "approvals":
      return select({ name: idea.name })
        .innerJoin(idea, and(eq(idea.id, event.ideaId), eq(idea.tripId, tripId)))
        .where(toTell);
    default:
      return select({}).where(toTell);
  }
}

function factsOf(event: NotifyEvent, row: Awaited<ReturnType<typeof recipients>>[number]) {
  return {
    ...event,
    tripName: row.tripName,
    actorName: row.actorName,
    name: row.name,
    bookingKind: row.bookingKind,
    flightNumber: row.flightNumber,
  } as MessageFacts;
}

// True when this trip hasn't sent a round of this kind for 30 minutes; takes the slot. One
// statement, so of two at the same moment only one gets it.
async function claimSlot(tripId: string, kind: "schedule" | "ideas", now: Date) {
  const claimed = await db
    .insert(notifyThrottle)
    .values({ tripId, kind, sentAt: now })
    .onConflictDoUpdate({
      target: [notifyThrottle.tripId, notifyThrottle.kind],
      set: { sentAt: now },
      setWhere: lte(notifyThrottle.sentAt, new Date(now.getTime() - LIMIT_MS)),
    })
    .returning({ tripId: notifyThrottle.tripId });
  return claimed.length > 0;
}

export async function sendNotifications(
  event: NotifyEvent,
  { now = new Date(), post = fetch }: { now?: Date; post?: typeof fetch } = {},
): Promise<void> {
  const vapid = settings();
  if (!vapid) {
    console.error("push-settings-unusable");
    return;
  }
  const phones = await recipients(event);
  // Nobody to tell: the 30-minute slot stays free.
  if (phones.length === 0) return;
  if (event.kind === "schedule" || event.kind === "ideas") {
    if (!(await claimSlot(event.tripId, event.kind, now))) return;
  }
  const message = JSON.stringify(messageFor(factsOf(event, phones[0]!)));

  await Promise.all(
    phones.map(async (phone) => {
      try {
        const request = generateRequestDetails(
          { endpoint: phone.address, keys: { p256dh: phone.p256dh, auth: phone.auth } },
          message,
          { vapidDetails: vapid, TTL: KEEP_SECONDS },
        );
        const answer = await post(request.endpoint, {
          method: request.method,
          headers: request.headers as unknown as HeadersInit,
          body: request.body as unknown as BodyInit,
          redirect: "manual",
          signal: AbortSignal.timeout(WAIT_MS),
        });
        // The push service no longer knows this phone.
        if (answer.status === 404 || answer.status === 410) {
          await db.delete(pushPhone).where(eq(pushPhone.id, phone.phoneId));
        } else if (!answer.ok) {
          console.error("push-failed");
        }
      } catch {
        console.error("push-failed");
      }
    }),
  );
}
