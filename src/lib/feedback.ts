import "server-only";
import { and, count, desc, eq, sql } from "drizzle-orm";
import { user } from "@/db/auth-schema";
import { feedback } from "@/db/trip-schema";
import { db } from "@/lib/db";
import type { FeedbackKind, FeedbackScreen, FeedbackStatus } from "@/lib/feedback-input";
import { isOwner } from "@/lib/owner";

// The only code that reads or writes feedback, apart from the notification sender and account
// deletion. A person reaches their own rows. The inbox is the owner's alone, and each of its
// functions checks that itself, so a new page can't forget to. Nothing returns an email, and
// nothing here is logged: a message must never end up in a log.

const DAY_LIMIT = 10;

// The two columns the table's checks limit to a list, with that list as their type.
const kind = sql<FeedbackKind>`${feedback.kind}`;
const status = sql<FeedbackStatus>`${feedback.status}`;

export type NewFeedback = {
  kind: FeedbackKind;
  message: string;
  screen: FeedbackScreen | null;
  device: string | null;
};

// "repeat" means this form was already saved. The person's row is locked first, so that two
// sends at the same moment can't both take the last place of the day.
export async function sendFeedback(
  userId: string,
  id: string,
  input: NewFeedback,
): Promise<"ok" | "repeat" | "limit"> {
  const [, inserted] = await db.batch([
    db.select({ id: user.id }).from(user).where(eq(user.id, userId)).for("no key update"),
    db
      .insert(feedback)
      .select(
        db
          .select({
            id: sql<string>`${id}::text`.as("id"),
            userId: sql<string>`${user.id}`.as("user_id"),
            kind: sql<FeedbackKind>`${input.kind}::text`.as("kind"),
            message: sql<string>`${input.message}::text`.as("message"),
            screen: sql<string | null>`${input.screen}::text`.as("screen"),
            device: sql<string | null>`${input.device}::text`.as("device"),
            status: sql<FeedbackStatus>`'new'::text`.as("status"),
            reply: sql<string | null>`null::text`.as("reply"),
            createdAt: sql<Date>`now()`.as("created_at"),
            updatedAt: sql<Date>`now()`.as("updated_at"),
          })
          .from(user)
          .where(
            and(
              eq(user.id, userId),
              sql`(select count(*) from feedback where feedback.user_id = ${userId} and feedback.created_at > now() - interval '24 hours') < ${DAY_LIMIT}`,
            ),
          ),
      )
      .onConflictDoNothing()
      .returning({ id: feedback.id }),
  ]);
  if (inserted.length > 0) return "ok";

  // Looked up before "limit" is answered, or a second tap on the 10th message would be refused.
  const existing = await db
    .select({ id: feedback.id })
    .from(feedback)
    .where(and(eq(feedback.id, id), eq(feedback.userId, userId)));
  return existing.length > 0 ? "repeat" : "limit";
}

export async function listMyFeedback(userId: string) {
  return db
    .select({
      id: feedback.id,
      kind,
      message: feedback.message,
      status,
      reply: feedback.reply,
      createdAt: feedback.createdAt,
    })
    .from(feedback)
    .where(eq(feedback.userId, userId))
    .orderBy(desc(feedback.createdAt));
}

const inboxColumns = {
  id: feedback.id,
  kind,
  message: feedback.message,
  status,
  createdAt: feedback.createdAt,
  senderId: user.id,
  senderName: user.name,
  senderImage: user.image,
};

export async function listInbox(userId: string, shown: FeedbackStatus) {
  if (!isOwner(userId)) return null;
  const [totals, items] = await Promise.all([
    db.select({ status, total: count() }).from(feedback).groupBy(feedback.status),
    db
      .select(inboxColumns)
      .from(feedback)
      .innerJoin(user, eq(user.id, feedback.userId))
      .where(eq(feedback.status, shown))
      .orderBy(desc(feedback.createdAt)),
  ]);
  const counts: Record<FeedbackStatus, number> = { new: 0, planned: 0, fixed: 0, "not-planned": 0 };
  for (const row of totals) counts[row.status] = row.total;
  return { counts, items };
}

export async function getInboxItem(userId: string, id: string) {
  if (!isOwner(userId)) return null;
  const [item] = await db
    .select({ ...inboxColumns, screen: feedback.screen, device: feedback.device, reply: feedback.reply })
    .from(feedback)
    .innerJoin(user, eq(user.id, feedback.userId))
    .where(eq(feedback.id, id));
  return item ?? null;
}

// `replied` is true only for a new or changed reply. The update that changes it decides, so a
// double tap on Save tells the sender once.
export async function answerFeedback(
  userId: string,
  id: string,
  answer: { status: FeedbackStatus; reply: string | null },
): Promise<{ replied: boolean } | null> {
  if (!isOwner(userId)) return null;
  const [changed, saved] = await db.batch([
    db
      .update(feedback)
      .set({ reply: answer.reply })
      .where(and(eq(feedback.id, id), sql`${feedback.reply} is distinct from ${answer.reply}::text`))
      .returning({ id: feedback.id }),
    db
      .update(feedback)
      .set({ status: answer.status })
      .where(eq(feedback.id, id))
      .returning({ id: feedback.id }),
  ]);
  if (saved.length === 0) return null;
  return { replied: changed.length > 0 && answer.reply !== null };
}
