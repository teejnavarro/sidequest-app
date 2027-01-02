import { IDBFactory, IDBKeyRange } from "fake-indexeddb";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { StoredTrip } from "@/lib/saved-copy-shape";

// What is really on the phone, read straight from its database and not through the store.
// Times are milliseconds. Each test gets a new, empty phone.

vi.stubGlobal("IDBKeyRange", IDBKeyRange);

const DAY = 86_400_000;
const REACHED = Date.parse("2027-05-01T09:12:00Z");

let idb: IDBFactory;
beforeEach(() => {
  idb = new IDBFactory();
});

async function open() {
  try {
    const { openStore } = await import("./store");
    return await openStore(idb);
  } catch (error) {
    return expect.fail(`src/lib/offline/store.ts can't be used: ${error}`);
  }
}

// Every record in the phone's two stores.
async function onPhone() {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = idb.open("sidequest");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  const all = (name: string) =>
    new Promise<Record<string, unknown>[]>((resolve, reject) => {
      const request = db.transaction(name).objectStore(name).getAll();
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  const found = { trips: await all("trips"), state: await all("state") };
  db.close();
  return found;
}

const tripWith = (qr: ArrayBuffer | null): StoredTrip => ({
  id: "trip-1",
  name: "Saigon barkada",
  destination: null,
  startDate: "2027-05-08",
  endDate: "2027-05-11",
  timeZone: "Asia/Ho_Chi_Minh",
  schedule: [],
  bookings: [],
  friends: [
    {
      firstName: "Ana",
      color: 1,
      accounts: [{ kind: "gcash", bankName: null, accountName: "Ana Reyes", number: "09171234567", qr }],
    },
  ],
});

// A phone where "maya" saved one trip at the last contact.
async function savedPhone() {
  const store = await open();
  const { eraseCount } = await store.readState();
  const trip = tripWith(Uint8Array.from([0xff, 0xd8, 0xff, 7]).buffer);
  expect(await store.markReached({ personId: "maya", now: REACHED, eraseCount })).toBe(true);
  expect(await store.saveTrip({ personId: "maya", savedAt: REACHED, trip, eraseCount })).toBe(true);
  return { store, eraseCount, trip };
}

describe("what the phone stores", () => {
  it("is exactly the format, person, time, details mark and trip", async () => {
    await savedPhone();
    const { trips } = await onPhone();
    const [record] = trips as { trip: StoredTrip }[];
    const qr = record.trip.friends[0].accounts[0].qr as ArrayBuffer;
    expect([...new Uint8Array(qr)]).toEqual([0xff, 0xd8, 0xff, 7]);
    expect(trips).toStrictEqual([
      { format: 1, personId: "maya", savedAt: REACHED, detailsErased: false, trip: tripWith(qr) },
    ]);
  });
});

describe("the 7-day rule on the phone", () => {
  it("erases only friends' payment details, from 7 days on, and turning the clock back changes nothing", async () => {
    const { store, trip } = await savedPhone();
    await store.applyAgeRule(REACHED + 7 * DAY - 1);
    expect((await store.readTrip("trip-1"))?.trip.friends[0].accounts).toHaveLength(1);

    await store.applyAgeRule(REACHED + 7 * DAY);
    const erased = [
      {
        format: 1,
        personId: "maya",
        savedAt: REACHED,
        detailsErased: true,
        trip: { ...trip, friends: [{ firstName: "Ana", color: 1, accounts: [] }] },
      },
    ];
    expect((await onPhone()).trips).toStrictEqual(erased);

    await store.applyAgeRule(REACHED + DAY);
    expect((await onPhone()).trips).toStrictEqual(erased);
    // The screen asks the rule with this time, so it must not go back with the clock.
    expect((await store.readState()).newestSeen).toBe(REACHED + 7 * DAY);
  });
});

describe("erasing everything", () => {
  it("leaves no trip and nothing about the person, and remembers that the app is installed", async () => {
    const { store } = await savedPhone();
    await store.switchOn();
    await store.eraseEverything();
    const { trips, state } = await onPhone();
    expect(trips).toEqual([]);
    expect(JSON.stringify(state)).not.toContain("maya");
    expect(JSON.stringify(state)).not.toContain(String(REACHED));
    expect((await store.readState()).on).toBe(true);
  });

  it("refuses a save and a contact that began before it", async () => {
    const { store, eraseCount, trip } = await savedPhone();
    const newCount = await store.eraseEverything();
    expect(await store.markReached({ personId: "maya", now: REACHED, eraseCount })).toBe(false);
    expect(await store.saveTrip({ personId: "maya", savedAt: REACHED, trip, eraseCount })).toBe(false);
    const { trips, state } = await onPhone();
    expect(trips).toEqual([]);
    expect(JSON.stringify(state)).not.toContain("maya");
    // Also when the same person signed in again meanwhile, with the count the erase gave back.
    expect(await store.markReached({ personId: "maya", now: REACHED, eraseCount: newCount })).toBe(true);
    expect(await store.saveTrip({ personId: "maya", savedAt: REACHED, trip, eraseCount })).toBe(false);
    expect((await onPhone()).trips).toEqual([]);
  });

  it("refuses a trip of someone other than the person on the phone", async () => {
    const { store, trip } = await savedPhone();
    const newCount = await store.eraseEverything();
    expect(await store.markReached({ personId: "ben", now: REACHED, eraseCount: newCount })).toBe(true);
    expect(await store.saveTrip({ personId: "maya", savedAt: REACHED, trip, eraseCount: newCount })).toBe(false);
    expect((await onPhone()).trips).toEqual([]);
  });

  it("wins from a save and a contact that are being written at the same moment", async () => {
    const { store, eraseCount, trip } = await savedPhone();
    const other = await open(); // another tab, signing out
    await Promise.all([
      store.saveTrip({ personId: "maya", savedAt: REACHED, trip, eraseCount }),
      store.markReached({ personId: "maya", now: REACHED, eraseCount }),
      other.eraseEverything(),
    ]);
    const { trips, state } = await onPhone();
    expect(trips).toEqual([]);
    expect(JSON.stringify(state)).not.toContain("maya");
  });
});
