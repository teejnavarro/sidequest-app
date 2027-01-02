import { IDBFactory, IDBKeyRange } from "fake-indexeddb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SavedTrip, StoredTrip } from "@/lib/saved-copy-shape";

// When a phone saves trips and when it erases them, with a stand-in for Sidequest's answers, the
// clock and the phone's database. Everything else is the real code.
//
// Choices the spec leaves open, so the build should match them: `now` gives milliseconds, `now`
// and `installed` are plain functions, `persist` gives a promise.

vi.stubGlobal("IDBKeyRange", IDBKeyRange);

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const START = Date.parse("2027-05-01T09:12:00Z");
const PICTURE = [0xff, 0xd8, 0xff, 1];
const NEW_PICTURE = [0xff, 0xd8, 0xff, 2];

type Answer = () => Response | Promise<Response>;
type Call = { start?: boolean; openTrip?: string };

const json = (body: unknown, status = 200) => Response.json(body, { status });
const html = (status = 200) =>
  new Response("<!doctype html><p>Log in</p>", { status, headers: { "Content-Type": "text/html" } });
const jpeg = (bytes: number[]) =>
  new Response(Uint8Array.from(bytes), { headers: { "Content-Type": "image/jpeg" } });
const failed: Answer = () => Promise.reject(new TypeError("Failed to fetch"));

// Like a browser: a redirect is an error when the caller asked for that, else the page it leads to.
const redirects = new WeakSet<Response>();
const redirected: Answer = () => {
  const page = html();
  redirects.add(page);
  return page;
};

const qrPath = (id: string) => `/profile/payment-details/${id}-gcash/qr`;
const copyPath = (id: string) => `/trips/${id}/saved-copy`;

const copyOf = (id: string, over: { name?: string; number?: string; qr?: string | null } = {}): SavedTrip => ({
  id,
  name: over.name ?? `Trip ${id}`,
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
      accounts: [
        {
          kind: "gcash",
          bankName: null,
          accountName: "Ana Reyes",
          number: over.number ?? "09171234567",
          qr: over.qr === undefined ? qrPath(id) : over.qr,
        },
      ],
    },
  ],
});

// Waits until nothing on the phone is moving any more. The database works in setImmediate turns.
async function quiet() {
  for (let turn = 0; turn < 300; turn++) await new Promise((resolve) => setImmediate(resolve));
}

// Waits until this address is the last one the phone asked for, however busy the computer is. If it
// never is, the caller's own check says what was asked instead.
async function untilAsked(asked: string[], path: string) {
  const giveUp = performance.now() + 4000;
  while (asked.at(-1) !== path && performance.now() < giveUp) await new Promise((resolve) => setImmediate(resolve));
}

function held() {
  let release = () => {};
  const until = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { until, release };
}

function newPhone() {
  const idb = new IDBFactory();
  const clock = { now: START };
  const asked: string[] = []; // every address the phone asked for, in order
  const answers = new Map<string, Answer>();

  async function fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
    const path = new URL(input instanceof Request ? input.url : String(input), "http://localhost").pathname;
    asked.push(path);
    const answer = answers.get(path);
    if (!answer) return new Response("Not found", { status: 404 });
    const gaveUp = new Promise<never>((_, reject) => {
      init?.signal?.addEventListener("abort", () => reject(new DOMException("Timed out", "TimeoutError")));
    });
    const response = await Promise.race([answer(), gaveUp]);
    if (redirects.has(response) && init?.redirect === "error") throw new TypeError("Failed to fetch");
    return response;
  }

  async function openPhoneStore() {
    try {
      const { openStore } = await import("./store");
      return await openStore(idb);
    } catch (error) {
      return expect.fail(`src/lib/offline/store.ts can't be used: ${error}`);
    }
  }

  // A page on this phone: the installed app, or a browser tab.
  async function page(installed: boolean, store = openPhoneStore) {
    let createSync;
    try {
      ({ createSync } = await import("./sync"));
    } catch (error) {
      return expect.fail(`src/lib/offline/sync.ts can't be loaded: ${error}`);
    }
    const run = createSync({
      store,
      fetch,
      now: () => clock.now,
      installed: () => installed,
      persist: async () => true,
    });
    return {
      begin: (call: Call) => run.sync(call),
      sync: async (call: Call) => {
        await run.sync(call);
        await quiet();
      },
      pause: run.pause,
      resume: run.resume,
    };
  }

  return {
    clock,
    asked,
    answers,
    openPhoneStore,
    app: (store?: typeof openPhoneStore) => page(true, store),
    tab: () => page(false),

    signedInAs(personId: string, tripIds: string[]) {
      answers.set("/saved-trips", () => json({ personId, tripIds }));
    },
    hasTrip(personId: string, trip: SavedTrip, picture = PICTURE) {
      answers.set(copyPath(trip.id), () => json({ format: 1, personId, trip }));
      answers.set(qrPath(trip.id), () => jpeg(picture));
    },

    // Every stored trip as plain values, with each picture as a list of its bytes.
    async trips() {
      const store = await openPhoneStore();
      const records = await store.readTrips();
      store.close();
      return records
        .map((record: { savedAt: number; personId: string; detailsErased: boolean; trip: StoredTrip }) => ({
          savedAt: record.savedAt,
          personId: record.personId,
          detailsErased: record.detailsErased,
          trip: {
            ...record.trip,
            friends: record.trip.friends.map((friend) => ({
              ...friend,
              accounts: friend.accounts.map((account) => ({
                ...account,
                qr: account.qr === null ? null : [...new Uint8Array(account.qr)],
              })),
            })),
          },
        }))
        .sort((a, b) => a.trip.id.localeCompare(b.trip.id));
    },
    async tripIds() {
      return (await this.trips()).map((record) => record.trip.id);
    },
    async person() {
      const store = await openPhoneStore();
      const { personId } = await store.readState();
      store.close();
      return personId ?? null;
    },
    async lastContact() {
      const store = await openPhoneStore();
      const { reachedAt } = await store.readState();
      store.close();
      return reachedAt;
    },
  };
}

// A phone where Maya's installed app saved these trips at START, all of them still current.
async function phoneWith(...ids: string[]) {
  const phone = newPhone();
  phone.signedInAs("maya", ids);
  for (const id of ids) phone.hasTrip("maya", copyOf(id));
  const app = await phone.app();
  for (const id of ids) await app.sync({ start: true, openTrip: id });
  expect(await phone.tripIds()).toEqual(ids);
  expect(await phone.person()).toBe("maya");
  phone.asked.length = 0;
  return phone;
}

const accountsOf = (records: { trip: { friends: { accounts: unknown[] }[] } }[]) =>
  records.flatMap((record) => record.trip.friends.flatMap((friend) => friend.accounts));

let phone: Awaited<ReturnType<typeof phoneWith>>;
beforeEach(() => {
  vi.restoreAllMocks();
});
afterEach(() => {
  vi.useRealTimers();
});

const pages = [
  { where: "in the installed app", open: () => phone.app() },
  { where: "in a browser tab", open: () => phone.tab() },
];

describe("payment details after 7 days without contact", () => {
  it.each(pages)("are erased $where, even with no internet, and the rest of the trip stays", async ({ open }) => {
    phone = await phoneWith("t1");
    phone.answers.set("/saved-trips", failed);
    phone.clock.now = START + 7 * DAY;
    await (await open()).sync({ start: true });
    const [record] = await phone.trips();
    expect(record.detailsErased).toBe(true);
    expect(accountsOf([record])).toEqual([]);
    expect(record.trip.name).toBe("Trip t1");
  });

  it("are not kept longer by visiting Sidequest in a browser tab", async () => {
    phone = await phoneWith("t1");
    phone.clock.now = START + 6 * DAY;
    await (await phone.tab()).sync({ start: true });
    expect(phone.asked).toContain("/saved-trips");
    expect(await phone.lastContact()).toBe(START);
    phone.clock.now = START + 7 * DAY;
    await (await phone.tab()).sync({ start: true });
    expect(accountsOf(await phone.trips())).toEqual([]);
  });

  it.each([
    ["8 days without contact", START + 8 * DAY],
    // The phone's clock was ahead when it saved the trip, so the copy looks newer than now.
    ["a clock that was wrong was set right", START - 2 * 60 * MINUTE],
  ])("come back once the installed app reaches Sidequest again, after %s", async (_, now) => {
    phone = await phoneWith("t1");
    phone.answers.set("/saved-trips", failed);
    phone.clock.now = now;
    await (await phone.app()).sync({ start: true });
    expect(accountsOf(await phone.trips())).toEqual([]);
    phone.signedInAs("maya", ["t1"]);
    await (await phone.app()).sync({ start: true });
    const [record] = await phone.trips();
    expect(record.detailsErased).toBe(false);
    expect(accountsOf([record])).toMatchObject([{ number: "09171234567", qr: PICTURE }]);
  });
});

describe("erasing what this phone may no longer hold", () => {
  it.each(pages)("erases everything $where when Sidequest says nobody is signed in", async ({ open }) => {
    phone = await phoneWith("t1", "t2");
    phone.answers.set("/saved-trips", () => json({ signedIn: false }, 401));
    await (await open()).sync({ start: true });
    expect(await phone.trips()).toEqual([]);
    expect(await phone.person()).toBeNull();
  });

  it("erases everything in the installed app when someone else signed in, and saves only their trip", async () => {
    phone = await phoneWith("t1", "t2");
    // Ben is in both trips. The copy of t1 can't be fetched, so Maya's would stay if it weren't erased.
    phone.signedInAs("ben", ["t1", "t2"]);
    phone.answers.set(copyPath("t1"), failed);
    phone.hasTrip("ben", copyOf("t2", { name: "Ben's view" }));
    await (await phone.app()).sync({ start: true, openTrip: "t2" });
    expect((await phone.trips()).map(({ personId, trip }) => [personId, trip.name])).toEqual([["ben", "Ben's view"]]);
    expect(await phone.person()).toBe("ben");
  });

  it("erases everything in a browser tab when someone else signed in, and saves nothing", async () => {
    phone = await phoneWith("t1", "t2");
    phone.signedInAs("ben", ["t2"]);
    phone.hasTrip("ben", copyOf("t2"));
    await (await phone.tab()).sync({ start: true, openTrip: "t2" });
    expect(await phone.trips()).toEqual([]);
    expect(await phone.person()).not.toBe("maya");
  });

  // Coming online is a start. The 15-minute limit must not delay it.
  it.each(pages)("erases a trip that left the list $where, a minute after the last contact", async ({ open }) => {
    phone = await phoneWith("t1", "t2");
    phone.signedInAs("maya", ["t2"]);
    phone.clock.now = START + MINUTE;
    await (await open()).sync({ start: true });
    expect(await phone.tripIds()).toEqual(["t2"]);
  });
});

describe("a failed request erases nothing", () => {
  const wrongLists: [string, Answer][] = [
    ["no connection", failed],
    ["a redirect", redirected],
    ["a 500", () => json({ error: "broken" }, 500)],
    ["a 401 page that isn't Sidequest's", () => html(401)],
    ["a 401 in JSON that isn't Sidequest's", () => json({ error: "unauthorized" }, 401)],
    ["a web page instead of the list", () => html()],
    ["JSON that isn't the list", () => json({ ok: true })],
  ];
  it.each(wrongLists)("when the list gives %s", async (_, answer) => {
    phone = await phoneWith("t1");
    const before = await phone.trips();
    phone.answers.set("/saved-trips", answer);
    phone.clock.now = START + 20 * MINUTE;
    await (await phone.app()).sync({ start: true });
    expect(phone.asked).toEqual(["/saved-trips"]);
    expect(await phone.trips()).toEqual(before);
    expect(await phone.person()).toBe("maya");
    expect(await phone.lastContact()).toBe(START);
  });

  it("when the list gives no answer for 20 seconds, and the next try works", async () => {
    phone = await phoneWith("t1");
    const before = await phone.trips();
    // Only the time limit's own clock is replaced; the database keeps running.
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    vi.spyOn(AbortSignal, "timeout").mockImplementation((ms) => {
      const limit = new AbortController();
      setTimeout(() => limit.abort(new DOMException("Timed out", "TimeoutError")), ms);
      return limit.signal;
    });
    phone.answers.set("/saved-trips", () => new Promise<Response>(() => {}));
    phone.clock.now = START + 20 * MINUTE;
    const app = await phone.app();
    const waiting = app.begin({ start: true });
    await untilAsked(phone.asked, "/saved-trips");
    expect(phone.asked).toEqual(["/saved-trips"]);
    vi.advanceTimersByTime(20_000);
    await waiting;
    await quiet();
    expect(await phone.trips()).toEqual(before);

    phone.signedInAs("maya", ["t1"]);
    await app.sync({ start: true });
    expect((await phone.trips())[0].savedAt).toBe(START + 20 * MINUTE);
  });

  const other = copyOf("t1", { name: "Changed" });
  const wrongParts: [string, string, Answer][] = [
    ["the copy gives a 404", copyPath("t1"), () => new Response("Not found", { status: 404 })],
    ["the copy gives a 500", copyPath("t1"), () => json({ error: "broken" }, 500)],
    ["the copy gives a web page", copyPath("t1"), () => html()],
    ["the copy has a newer format", copyPath("t1"), () => json({ format: 2, personId: "maya", trip: other })],
    ["the copy is someone else's", copyPath("t1"), () => json({ format: 1, personId: "ben", trip: other })],
    ["the QR has no connection", qrPath("t1"), failed],
    ["the QR gives a 500", qrPath("t1"), () => json({ error: "broken" }, 500)],
    ["the QR gives a redirect", qrPath("t1"), redirected],
    ["the QR gives a web page", qrPath("t1"), () => html()],
  ];
  it.each(wrongParts)("when %s: the whole earlier copy stays", async (_, path, answer) => {
    phone = await phoneWith("t1");
    const before = await phone.trips();
    phone.hasTrip("maya", other, NEW_PICTURE);
    phone.answers.set(path, answer);
    phone.clock.now = START + 20 * MINUTE;
    await (await phone.app()).sync({ start: true });
    expect(phone.asked).toContain(path);
    expect(await phone.trips()).toEqual(before);
  });
});

describe("a QR that answers 404", () => {
  const gone: Answer = () => new Response("Not found", { status: 404 });

  // The trip as it is after a refresh in which the route of Ana's QR gave a 404.
  async function refreshedWith(over: { number?: string; qr?: null }) {
    phone = await phoneWith("t1");
    phone.hasTrip("maya", copyOf("t1", { name: "New name", ...over }));
    phone.answers.set(qrPath("t1"), gone);
    phone.clock.now = START + 20 * MINUTE;
    await (await phone.app()).sync({ start: true });
    const [record] = await phone.trips();
    expect(record).toMatchObject({ savedAt: START + 20 * MINUTE, trip: { name: "New name" } });
    return accountsOf([record]);
  }

  it("keeps the picture saved before for the same account, and refreshes the rest", async () => {
    expect(await refreshedWith({})).toMatchObject([{ number: "09171234567", qr: PICTURE }]);
  });

  it("doesn't put the earlier picture beside a changed number", async () => {
    expect(await refreshedWith({ number: "09998887777" })).toMatchObject([{ number: "09998887777", qr: null }]);
  });

  it("keeps no picture when the friend removed it", async () => {
    expect(await refreshedWith({ qr: null })).toMatchObject([{ number: "09171234567", qr: null }]);
  });

  it("doesn't stop a trip from being saved the first time", async () => {
    phone = newPhone();
    phone.signedInAs("maya", ["t1"]);
    phone.hasTrip("maya", copyOf("t1"));
    phone.answers.set(qrPath("t1"), gone);
    await (await phone.app()).sync({ start: true, openTrip: "t1" });
    expect(accountsOf(await phone.trips())).toMatchObject([{ number: "09171234567", qr: null }]);
  });
});

describe("signing out while a save is under way", () => {
  it.each([
    ["the list", "/saved-trips"],
    ["the copy", copyPath("t1")],
    ["the QR", qrPath("t1")],
  ])("writes nothing back when %s was still being asked", async (_, path) => {
    phone = newPhone();
    phone.signedInAs("maya", ["t1"]);
    phone.hasTrip("maya", copyOf("t1"));
    const answer = phone.answers.get(path)!;
    const { until, release } = held();
    phone.answers.set(path, async () => {
      await until;
      return answer();
    });
    const saving = (await phone.app()).begin({ start: true, openTrip: "t1" });
    await untilAsked(phone.asked, path);
    expect(phone.asked.at(-1)).toBe(path);

    const store = await phone.openPhoneStore();
    await store.eraseEverything();
    store.close();
    // From here Sidequest would answer that nobody is signed in, but this run already has its list.
    release();
    await saving;
    await quiet();
    expect(await phone.trips()).toEqual([]);
    expect(await phone.person()).toBeNull();
  });

  // Ben's list makes this run erase Maya's trips itself, which must not hide that Ben signed out.
  it("writes nothing back when the list was being asked for someone new on this phone", async () => {
    phone = await phoneWith("t1");
    phone.hasTrip("ben", copyOf("t1"));
    const { until, release } = held();
    phone.answers.set("/saved-trips", async () => {
      await until;
      return json({ personId: "ben", tripIds: ["t1"] });
    });
    const saving = (await phone.app()).begin({ start: true, openTrip: "t1" });
    await untilAsked(phone.asked, "/saved-trips");
    expect(phone.asked).toEqual(["/saved-trips"]);

    const store = await phone.openPhoneStore();
    await store.eraseEverything();
    store.close();
    release();
    await saving;
    await quiet();
    expect(await phone.trips()).toEqual([]);
    expect(await phone.person()).toBeNull();
  });

  // The phone is already empty here, but Sidequest still answers that Maya is signed in.
  it("asks and saves nothing while syncing is paused, and saves again once it may go on", async () => {
    phone = newPhone();
    phone.signedInAs("maya", ["t1"]);
    phone.hasTrip("maya", copyOf("t1"));
    const app = await phone.app();
    app.pause();
    await app.sync({ start: true, openTrip: "t1" });
    expect(phone.asked).toEqual([]);
    expect(await phone.trips()).toEqual([]);
    app.resume();
    await app.sync({ start: true, openTrip: "t1" });
    expect(await phone.tripIds()).toEqual(["t1"]);
  });

  // The run is held just before it reads the phone's state, so it reads it after the erase. Sidequest
  // still answers that Maya is signed in, as it does until signing out is done.
  it("writes nothing back when a save had only just started, and does it once it may go on", async () => {
    phone = await phoneWith("t1");
    const reading = held();
    const erased = held();
    const app = await phone.app(async () => {
      const store = await phone.openPhoneStore();
      return {
        ...store,
        readState: async () => {
          reading.release();
          await erased.until;
          return store.readState();
        },
      };
    });
    const saving = app.begin({ start: true, openTrip: "t1" });
    await reading.until;

    app.pause();
    const store = await phone.openPhoneStore();
    await store.eraseEverything();
    store.close();
    erased.release();
    await saving;
    await quiet();
    expect(phone.asked).toEqual([]);
    expect(await phone.trips()).toEqual([]);
    expect(await phone.person()).toBeNull();

    // Signing out was refused. The new call names no trip, so only the kept one can save it.
    app.resume();
    await app.sync({});
    expect(await phone.tripIds()).toEqual(["t1"]);
  });
});

describe("which trips are saved", () => {
  it("saves nothing from a browser tab, neither the open trip nor a newer copy", async () => {
    phone = await phoneWith("t1");
    const before = await phone.trips();
    phone.signedInAs("maya", ["t1", "t2"]);
    phone.hasTrip("maya", copyOf("t1", { name: "Changed" }));
    phone.hasTrip("maya", copyOf("t2"));
    phone.clock.now = START + 20 * MINUTE;
    await (await phone.tab()).sync({ start: true, openTrip: "t2" });
    expect(phone.asked).toEqual(["/saved-trips"]);
    expect(await phone.trips()).toEqual(before);
  });

  it("saves every trip opened while the start check is still running", async () => {
    phone = newPhone();
    phone.signedInAs("maya", ["t1", "t2"]);
    phone.hasTrip("maya", copyOf("t1"));
    phone.hasTrip("maya", copyOf("t2"));
    const { until, release } = held();
    phone.answers.set("/saved-trips", async () => {
      await until;
      return json({ personId: "maya", tripIds: ["t1", "t2"] });
    });
    const app = await phone.app();
    const calls = [app.begin({ start: true })];
    await untilAsked(phone.asked, "/saved-trips");
    expect(phone.asked).toEqual(["/saved-trips"]);
    calls.push(app.begin({ openTrip: "t1" }), app.begin({ openTrip: "t2" }));
    release();
    await Promise.all(calls);
    await quiet();
    expect(await phone.tripIds()).toEqual(["t1", "t2"]);
  });

  it("doesn't fetch or save an open trip that isn't in the list, such as one that has ended", async () => {
    phone = newPhone();
    phone.signedInAs("maya", ["t1"]);
    phone.hasTrip("maya", copyOf("t1"));
    phone.hasTrip("maya", copyOf("ended"));
    const app = await phone.app();
    await app.sync({ openTrip: "ended" });
    expect(phone.asked).toEqual(["/saved-trips"]);
    expect(await phone.trips()).toEqual([]);
    await app.sync({ openTrip: "t1" });
    expect(await phone.tripIds()).toEqual(["t1"]);
  });
});
