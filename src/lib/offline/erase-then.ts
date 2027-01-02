import { phoneNotifications } from "@/lib/offline/phone-notifications";
import { openStore } from "@/lib/offline/store";
import { offlineSync } from "@/lib/offline/sync";

async function eraseSaved() {
  const store = await openStore();
  try {
    await store.eraseEverything();
  } finally {
    store.close();
  }
}

// Side by side, so a push service that hangs can't keep the saved trips on the phone.
const eraseAll = () => Promise.allSettled([eraseSaved(), phoneNotifications.release()]);

// For signing out and deleting the account: empties the phone and cancels its notifications
// first, then does the action. A phone that can't, or takes too long, never stops the action.
export async function eraseThen<T>(
  action: () => Promise<T>,
  {
    erase = eraseAll,
    pause = offlineSync.pause,
    resume = offlineSync.resume,
    limitMs = 2000,
  }: { erase?: () => Promise<unknown>; pause?: () => void; resume?: () => void; limitMs?: number } = {},
): Promise<T> {
  pause();
  try {
    await Promise.race([erase(), new Promise((resolve) => setTimeout(resolve, limitMs))]);
  } catch {
    // The next visit to Sidequest erases, once it answers that nobody is signed in.
  }
  try {
    return await action(); // outside the catch, so its redirect works
  } finally {
    resume();
  }
}
