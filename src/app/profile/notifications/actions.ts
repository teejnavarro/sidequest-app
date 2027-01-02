"use server";

import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/current-user";
import { isNotifyKind } from "@/lib/notify-kinds";
import { setNotifyKind } from "@/lib/notify-settings";
import { isOwner } from "@/lib/owner";
import { setTripMuted } from "@/lib/trips";

// The switches on the Notifications card. The arguments come from the browser, so they are
// checked like a form. `ok: false` sends the switch back.

async function save(write: (userId: string) => Promise<boolean>): Promise<{ ok: boolean }> {
  const user = await getCurrentUser(); // never trust the client: re-check the session
  try {
    if (!(await write(user.id))) return { ok: false };
  } catch {
    return { ok: false };
  }
  revalidatePath("/profile");
  return { ok: true };
}

export async function setKindAction(kind: string, on: boolean): Promise<{ ok: boolean }> {
  return save(async (userId) => {
    if (!isNotifyKind(kind) || typeof on !== "boolean") return false;
    if (kind === "feedback" && !isOwner(userId)) return false;
    await setNotifyKind(userId, kind, on);
    return true;
  });
}

export async function setTripMutedAction(tripId: string, muted: boolean): Promise<{ ok: boolean }> {
  return save(async (userId) => {
    if (typeof tripId !== "string" || typeof muted !== "boolean") return false;
    return setTripMuted(tripId, userId, muted);
  });
}
