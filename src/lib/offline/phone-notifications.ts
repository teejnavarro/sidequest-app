import { openStore, type Store } from "@/lib/offline/store";

// This phone's side of notifications. The phone remembers whose notifications it has, written
// before it subscribes and cleared only after unsubscribing worked, so there is never a
// subscription without a known owner, and a failed cancel is tried again.

const REQUEST_MS = 20_000;
const WORKER_MS = 10_000;

type Options = {
  store: () => Promise<Store>;
  // The worker registered now, or nothing. Never waits for one.
  registration: () => Promise<ServiceWorkerRegistration | undefined>;
  fetch: (input: string, init: RequestInit) => Promise<Response>;
};

const keyBytes = (publicKey: string) =>
  Uint8Array.from(atob(publicKey.replace(/-/g, "+").replace(/_/g, "/")), (char) => char.charCodeAt(0));

function madeWith(subscription: PushSubscription, key: Uint8Array) {
  const used = new Uint8Array(subscription.options.applicationServerKey ?? new ArrayBuffer(0));
  return used.length === key.length && used.every((byte, index) => byte === key[index]);
}

export function createPhoneNotifications(options: Options) {
  async function withStore<T>(work: (store: Store) => Promise<T>): Promise<T> {
    const store = await options.store();
    try {
      return await work(store);
    } finally {
      store.close();
    }
  }
  const readOwner = () => withStore((store) => store.readNotifyOwner());
  const clearOwner = (personId: string) => withStore((store) => store.clearNotifyOwner(personId));
  const current = async () => (await options.registration())?.pushManager.getSubscription();

  async function ask(method: "POST" | "DELETE", body: object) {
    const response = await options.fetch("/profile/phone", {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      redirect: "error",
      signal: AbortSignal.timeout(REQUEST_MS),
    });
    if (response.status !== 204) throw new Error("phone-not-saved");
  }

  function register(subscription: PushSubscription) {
    const { endpoint, keys } = subscription.toJSON();
    return ask("POST", { address: endpoint, p256dh: keys?.p256dh, auth: keys?.auth });
  }

  // True once this phone has no subscription and the owner is cleared.
  async function turnOff(personId: string): Promise<boolean> {
    const subscription = await current();
    if (subscription) {
      const [unsubscribed] = await Promise.allSettled([
        subscription.unsubscribe(),
        ask("DELETE", { address: subscription.endpoint }),
      ]);
      if (unsubscribed.status !== "fulfilled" || !unsubscribed.value) return false;
    }
    await clearOwner(personId);
    return true;
  }

  async function isOn(personId: string): Promise<boolean> {
    if (globalThis.Notification?.permission !== "granted") return false;
    return Boolean(await current()) && (await readOwner()) === personId;
  }

  return {
    turnOff,
    isOn,

    async turnOn(personId: string, publicKey: string): Promise<void> {
      let worker: ServiceWorkerRegistration | undefined;
      try {
        worker = await Promise.race([
          navigator.serviceWorker.ready,
          new Promise<never>((_, reject) => setTimeout(() => reject(new Error("no-worker")), WORKER_MS)),
        ]);
        const key = keyBytes(publicKey);
        const before = await worker.pushManager.getSubscription();
        if (before && ((await readOwner()) !== personId || !madeWith(before, key))) {
          if (!(await before.unsubscribe())) throw new Error("still-subscribed");
        }
        await withStore((store) => store.writeNotifyOwner(personId));
        await register(await worker.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key }));
      } catch (error) {
        try {
          const made = await worker?.pushManager.getSubscription();
          if (!made || (await made.unsubscribe())) await clearOwner(personId);
        } catch {
          // The owner stays, so the next start can cancel.
        }
        throw error;
      }
    },

    // Puts the server's row back if it was lost. A failure changes nothing on this phone.
    async registerAgain(personId: string): Promise<void> {
      const subscription = await current();
      if (subscription && (await isOn(personId))) await register(subscription);
    },

    // Without asking the server: nobody, or someone else, is signed in.
    async cancel(personId: string): Promise<void> {
      if ((await readOwner()) !== personId) return;
      const subscription = await current();
      if (subscription && !(await subscription.unsubscribe())) return;
      await clearOwner(personId);
    },

    // For signing out and deleting the account.
    async release(): Promise<void> {
      const owner = await readOwner();
      if (owner !== null) await turnOff(owner);
    },
  };
}

// This page's own instance.
export const phoneNotifications = createPhoneNotifications({
  store: () => openStore(),
  registration: async () => navigator.serviceWorker?.getRegistration(),
  fetch: (input, init) => window.fetch(input, init),
});
