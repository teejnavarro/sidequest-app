import { installed } from "@/lib/offline/installed";
import { phoneNotifications } from "@/lib/offline/phone-notifications";
import { openStore, type Store, type StoredRecord } from "@/lib/offline/store";
import { readAnswer, toStoredTrip, type SavedAccount } from "@/lib/saved-copy-shape";

// When this phone saves trips and when it erases them. A failed or unexpected answer never
// erases anything: only Sidequest's own "nobody is signed in" and another person's id do. The
// same two answers cancel this phone's notifications.

const FRESH_MS = 15 * 60 * 1000;
const REQUEST_MS = 20_000;

type Call = { start?: boolean; openTrip?: string };
type Pending = { start: boolean; openTrips: Set<string> };

type Options = {
  store: () => Promise<Store>;
  fetch: (input: string, init: RequestInit) => Promise<Response>;
  now: () => number; // milliseconds
  installed: () => boolean;
  persist: () => Promise<unknown>;
  cancelNotifications?: (personId: string) => Promise<unknown>;
};

export function createSync(options: Options) {
  const { store, now } = options;
  const listeners = new Set<() => void>();
  let pending: Pending | null = null;
  let running: Promise<void> | null = null;
  let paused = false;
  let persisted = false;

  // A redirect, such as a Wi-Fi's sign-in page, is a failed request.
  const get = (path: string) =>
    options.fetch(path, { redirect: "error", cache: "no-store", signal: AbortSignal.timeout(REQUEST_MS) });

  // The picture saved before for this same account, on this phone as it is now.
  async function pictureBefore(db: Store, tripId: string, personId: string, account: SavedAccount) {
    const record = await db.readTrip(tripId);
    if (record?.personId !== personId) return null;
    const same = record.trip.friends
      .flatMap((friend) => friend.accounts)
      .find(
        (old) =>
          old.kind === account.kind &&
          old.bankName === account.bankName &&
          old.accountName === account.accountName &&
          old.number === account.number,
      );
    return same?.qr ?? null;
  }

  // Fetches one trip and its pictures, then saves them together. Any doubt keeps what is there.
  async function saveOne(db: Store, tripId: string, personId: string, eraseCount: number) {
    const response = await get(`/trips/${tripId}/saved-copy`);
    if (response.status !== 200) return;
    const answer = readAnswer(await response.json());
    if (!answer || answer.personId !== personId || answer.trip.id !== tripId) return;

    const pictures = new Map<string, ArrayBuffer | null>();
    for (const account of answer.trip.friends.flatMap((friend) => friend.accounts)) {
      if (account.qr === null) continue;
      const picture = await get(account.qr);
      // The route gives 404 also when the image store can't be reached.
      if (picture.status === 404) {
        pictures.set(account.qr, await pictureBefore(db, tripId, personId, account));
        continue;
      }
      if (picture.status !== 200) return;
      const bytes = await picture.arrayBuffer();
      const [first, second, third] = new Uint8Array(bytes);
      if (first !== 0xff || second !== 0xd8 || third !== 0xff) return; // not a JPEG
      pictures.set(account.qr, bytes);
    }

    const trip = toStoredTrip(answer.trip, pictures);
    if (!(await db.saveTrip({ personId, savedAt: now(), trip, eraseCount }))) return;
    if (!persisted) {
      persisted = true;
      options.persist().catch(() => {});
    }
    listeners.forEach((listener) => listener());
  }

  // Adds a call to the ones waiting for the next run.
  function keep(start: boolean, openTrips: Iterable<string>) {
    pending ??= { start: false, openTrips: new Set() };
    pending.start ||= start;
    for (const id of openTrips) pending.openTrips.add(id);
  }

  async function once(db: Store, { start, openTrips }: Pending) {
    await db.applyAgeRule(now());
    const state = await db.readState();
    const owner = await db.readNotifyOwner(); // whose notifications this phone has
    let { eraseCount } = state; // everything later in this run is checked against it
    // Paused by now, the count may already be the one from after a sign-out's erase.
    if (paused) return keep(start, openTrips);
    const app = options.installed();
    // A tab with nothing saved has only notifications to look after, and only at a start.
    if (!app && state.personId === null && !(start && owner !== null)) return;

    const due = (record: StoredRecord) => record.detailsErased || now() - record.savedAt >= FRESH_MS;
    if (!start && Math.abs(now() - state.reachedAt) < FRESH_MS) {
      const records = await db.readTrips();
      const saved = new Set(records.map((record) => record.trip.id));
      if ([...openTrips].every((id) => saved.has(id)) && !records.some((record) => record.detailsErased)) return;
    }

    const response = await get("/saved-trips");
    if (response.status === 401) {
      const body = await response.json(); // a page that isn't JSON throws, and erases nothing
      if (body?.signedIn === false) {
        // Neither waits for the other to work.
        await Promise.allSettled([
          db.eraseEverything(),
          owner === null ? null : options.cancelNotifications?.(owner),
        ]);
      }
      return;
    }
    if (response.status !== 200) return;
    const { personId, tripIds } = (await response.json()) ?? {};
    if (typeof personId !== "string" || !Array.isArray(tripIds) || !tripIds.every((id) => typeof id === "string")) return;
    const otherSaved = state.personId !== null && state.personId !== personId;
    const [erased] = await Promise.allSettled([
      otherSaved ? db.eraseEverything() : null,
      owner === null || owner === personId ? null : options.cancelNotifications?.(owner),
    ]);
    if (otherSaved) {
      // Failed, or something else erased meanwhile, such as a sign-out.
      if (erased.status !== "fulfilled" || erased.value !== eraseCount + 1) return;
      eraseCount += 1;
    }
    await db.keepOnly(tripIds);

    // A browser tab's visit never counts as contact and never saves.
    if (!app) return;
    if (!(await db.markReached({ personId, now: now(), eraseCount }))) return;
    const records = new Map((await db.readTrips()).map((record) => [record.trip.id, record]));
    // Only trips in the list just returned are fetched, so an ended one is never saved.
    for (const id of tripIds) {
      const record = records.get(id);
      if (!openTrips.has(id) && !(record && due(record))) continue;
      await saveOne(db, id, personId, eraseCount).catch(() => {});
    }
  }

  async function drain() {
    while (pending && !paused) {
      const call = pending;
      pending = null;
      try {
        const db = await store();
        try {
          await once(db, call);
        } finally {
          db.close();
        }
      } catch {
        // No database or no answer: what is saved stays as it is.
      }
    }
    running = null;
  }

  // A call made during a run is merged into one follow-up run, never dropped.
  function sync({ start = false, openTrip }: Call): Promise<void> {
    keep(start, openTrip ? [openTrip] : []);
    if (paused) return Promise.resolve();
    return (running ??= drain());
  }

  return {
    sync,
    pause() {
      paused = true;
    },
    resume() {
      paused = false;
      if (pending) running ??= drain();
    },
    // Told each time a trip has been saved. Returns the way to stop being told.
    onSaved(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}

// This page's own instance.
export const offlineSync = createSync({
  store: () => openStore(),
  fetch: (input, init) => window.fetch(input, init),
  now: () => Date.now(),
  installed,
  persist: async () => navigator.storage?.persist(),
  cancelNotifications: (personId) => phoneNotifications.cancel(personId),
});
