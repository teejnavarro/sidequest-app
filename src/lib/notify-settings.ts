import "server-only";
import { eq } from "drizzle-orm";
import { notifySetting } from "@/db/trip-schema";
import { db } from "@/lib/db";
import { NOTIFY_KINDS, type NotifyKind } from "@/lib/notify-kinds";

// The person's switch for each kind of notification. No row means the defaults.
export async function getNotifySettings(userId: string): Promise<Record<NotifyKind, boolean>> {
  const [row] = await db.select().from(notifySetting).where(eq(notifySetting.userId, userId));
  return Object.fromEntries(
    NOTIFY_KINDS.map(({ kind, byDefault }) => [kind, row?.[kind] ?? byDefault]),
  ) as Record<NotifyKind, boolean>;
}

// Changes one switch. A first row takes the defaults for the others.
export async function setNotifyKind(userId: string, kind: NotifyKind, on: boolean): Promise<void> {
  await db
    .insert(notifySetting)
    .values({ userId, [kind]: on })
    .onConflictDoUpdate({ target: notifySetting.userId, set: { [kind]: on } });
}
