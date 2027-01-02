import "server-only";
import { and, eq } from "drizzle-orm";
import { pushPhone } from "@/db/trip-schema";
import { db } from "@/lib/db";
import type { readPhone } from "@/lib/push-address";

// The phones that get notifications. A phone is its address: whoever registers it last is the
// person it belongs to, and a person can only forget their own.
export async function savePhone(userId: string, phone: NonNullable<ReturnType<typeof readPhone>>): Promise<void> {
  const { address, p256dh, auth } = phone;
  await db
    .insert(pushPhone)
    .values({ userId, address, p256dh, auth })
    .onConflictDoUpdate({ target: pushPhone.address, set: { userId, p256dh, auth } });
}

export async function forgetPhone(userId: string, address: string): Promise<void> {
  await db.delete(pushPhone).where(and(eq(pushPhone.userId, userId), eq(pushPhone.address, address)));
}
