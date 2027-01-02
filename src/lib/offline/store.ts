import { detailsExpired } from "@/lib/offline/age";
import { SAVED_FORMAT, type StoredTrip } from "@/lib/saved-copy-shape";

// The trips saved on this phone, in the browser's own database. Safe with several tabs open:
// each change is one transaction, and a save checks inside it that nothing was erased meanwhile.

export type StoredRecord = {
  format: number;
  personId: string;
  savedAt: number;
  detailsErased: boolean;
  trip: StoredTrip;
};

export type State = {
  on: boolean; // the installed app has switched no-internet viewing on; says nothing about a person
  personId: string | null;
  reachedAt: number; // the last contact by the installed app, 0 for none
  newestSeen: number;
  eraseCount: number;
};

const EMPTY: State = { on: false, personId: null, reachedAt: 0, newestSeen: 0, eraseCount: 0 };
const STATE_KEY = "app";
// Whose notifications this phone has. Its own key, so eraseEverything leaves it alone.
const OWNER_KEY = "notifications";

const ask = <T>(request: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

export async function openStore(idb: IDBFactory = indexedDB) {
  const opening = idb.open("sidequest", 1);
  opening.onupgradeneeded = () => {
    opening.result.createObjectStore("trips", { keyPath: "trip.id" });
    opening.result.createObjectStore("state");
  };
  const db = await ask(opening);
  db.onversionchange = () => db.close();

  // One transaction over both stores. Only database requests may be awaited inside it.
  async function run<T>(
    mode: IDBTransactionMode,
    work: (trips: IDBObjectStore, state: IDBObjectStore) => Promise<T>,
  ): Promise<T> {
    const transaction = db.transaction(["trips", "state"], mode);
    const done = new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onabort = () => reject(transaction.error);
    });
    done.catch(() => {}); // awaited below, unless the work itself failed first
    const result = await work(transaction.objectStore("trips"), transaction.objectStore("state"));
    await done;
    return result;
  }

  const stateIn = async (state: IDBObjectStore): Promise<State> => ({
    ...EMPTY,
    ...((await ask(state.get(STATE_KEY))) as Partial<State> | undefined),
  });
  const recordsIn = async (trips: IDBObjectStore) => (await ask(trips.getAll())) as StoredRecord[];

  return {
    readState: () => run("readonly", (_, state) => stateIn(state)),

    switchOn: () =>
      run("readwrite", async (_, state) => {
        await ask(state.put({ ...(await stateIn(state)), on: true }, STATE_KEY));
      }),

    // Empties the stores; never deletes the database, which another tab could block.
    eraseEverything: () =>
      run("readwrite", async (trips, state) => {
        const { on, eraseCount } = await stateIn(state);
        await ask(trips.clear());
        await ask(state.put({ ...EMPTY, on, eraseCount: eraseCount + 1 }, STATE_KEY));
        return eraseCount + 1;
      }),

    markReached: ({ personId, now, eraseCount }: { personId: string; now: number; eraseCount: number }) =>
      run("readwrite", async (_, state) => {
        const current = await stateIn(state);
        if (current.eraseCount !== eraseCount) return false;
        await ask(state.put({ ...current, personId, reachedAt: now, newestSeen: now }, STATE_KEY));
        return true;
      }),

    saveTrip: ({ personId, savedAt, trip, eraseCount }: { personId: string; savedAt: number; trip: StoredTrip; eraseCount: number }) =>
      run("readwrite", async (trips, state) => {
        const current = await stateIn(state);
        if (current.eraseCount !== eraseCount || current.personId !== personId) return false;
        const record: StoredRecord = { format: SAVED_FORMAT, personId, savedAt, detailsErased: false, trip };
        await ask(trips.put(record));
        return true;
      }),

    keepOnly: (tripIds: string[]) =>
      run("readwrite", async (trips) => {
        const keep = new Set<IDBValidKey>(tripIds);
        for (const key of await ask(trips.getAllKeys())) {
          if (!keep.has(key)) await ask(trips.delete(key));
        }
      }),

    // Erases friends' payment details once they are too old. A record in another format can't
    // be read, so it goes whole.
    applyAgeRule: (now: number) =>
      run("readwrite", async (trips, state) => {
        const current = await stateIn(state);
        if (!current.reachedAt) return;
        const newestSeen = Math.max(now, current.newestSeen);
        await ask(state.put({ ...current, newestSeen }, STATE_KEY));
        if (!detailsExpired({ now, reachedAt: current.reachedAt, newestSeen })) return;
        for (const record of await recordsIn(trips)) {
          if (record.format !== SAVED_FORMAT) {
            await ask(trips.delete(record.trip.id));
            continue;
          }
          const friends = record.trip.friends.map((friend) => ({ ...friend, accounts: [] }));
          await ask(trips.put({ ...record, detailsErased: true, trip: { ...record.trip, friends } }));
        }
      }),

    readTrip: (id: string) =>
      run("readonly", async (trips) => {
        const record = (await ask(trips.get(id))) as StoredRecord | undefined;
        return record?.format === SAVED_FORMAT ? record : null;
      }),

    readTrips: () =>
      run("readonly", async (trips) => (await recordsIn(trips)).filter((record) => record.format === SAVED_FORMAT)),

    readNotifyOwner: () =>
      run("readonly", async (_, state) => ((await ask(state.get(OWNER_KEY))) as string | undefined) ?? null),

    writeNotifyOwner: (personId: string) =>
      run("readwrite", async (_, state) => {
        await ask(state.put(personId, OWNER_KEY));
      }),

    // Only while that person is still the owner.
    clearNotifyOwner: (personId: string) =>
      run("readwrite", async (_, state) => {
        if ((await ask(state.get(OWNER_KEY))) === personId) await ask(state.delete(OWNER_KEY));
      }),

    close: () => db.close(),
  };
}

export type Store = Awaited<ReturnType<typeof openStore>>;
