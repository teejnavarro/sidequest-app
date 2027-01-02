import { IDBFactory, IDBKeyRange } from "fake-indexeddb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { eraseThen } from "./erase-then"; // not loaded inside a test: that takes real time, which a replaced clock misses
import { openStore } from "./store";
import { createSync } from "./sync";

// When a phone cancels the notifications it has: nobody, or someone else, is signed in, or the
// person signs out. Stand-ins for Sidequest's answers and for the browser's subscription; the
// phone's database and everything else is the real code.
//
// A choice the spec leaves open, so the build should match it: createPhoneNotifications is given
// `store` as createSync is, a function that opens it, and `registration` as a function too.

vi.stubGlobal("IDBKeyRange", IDBKeyRange);

const NOW = Date.parse("2027-05-01T09:12:00Z");
const ADDRESS = "https://fcm.googleapis.com/fcm/send/mayas-phone";

type Answer = () => Response | Promise<Response>;
const json = (body: unknown, status = 200) => Response.json(body, { status });
const html = (status = 200) =>
  new Response("<!doctype html><p>Log in</p>", { status, headers: { "Content-Type": "text/html" } });
const signedOut: Answer = () => json({ signedIn: false }, 401);
const signedInAs = (personId: string, tripIds: string[] = []) => () => json({ personId, tripIds });

// Waits until nothing on the phone is moving any more. The database works in setImmediate turns.
async function quiet() {
  for (let turn = 0; turn < 300; turn++) await new Promise((resolve) => setImmediate(resolve));
}

// A phone that shows Maya's notifications.
async function mayasPhone() {
  const idb = new IDBFactory();
  const open = () => openStore(idb);
  const phone = {
    idb,
    subscribed: true,
    unsubscribe: async () => true as boolean, // what the browser does when asked
    unsubscribeCalls: 0,
    asked: [] as string[],
    forgotten: [] as unknown[], // the addresses Sidequest was asked to forget
    registered: [] as unknown[], // the phones Sidequest was asked to save
    answer: signedOut as Answer,
    forget: (async () => new Response(null, { status: 204 })) as Answer,
  };
  const subscription = {
    endpoint: ADDRESS,
    unsubscribe: async () => {
      phone.unsubscribeCalls += 1;
      const done = await phone.unsubscribe();
      if (done) phone.subscribed = false;
      return done;
    },
    toJSON: () => ({ endpoint: ADDRESS, keys: { p256dh: "mayas-key", auth: "mayas-auth" } }),
  };
  const registration = {
    pushManager: {
      getSubscription: async () => (phone.subscribed ? subscription : null),
      subscribe: async () => {
        phone.subscribed = true;
        return subscription;
      },
    },
  };

  async function fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
    const path = new URL(String(input), "http://localhost").pathname;
    phone.asked.push(path);
    if (path === "/saved-trips") return phone.answer();
    if (path === "/profile/phone" && init?.method === "DELETE") {
      phone.forgotten.push(JSON.parse(String(init.body)));
      return phone.forget();
    }
    if (path === "/profile/phone" && init?.method === "POST") {
      phone.registered.push(JSON.parse(String(init.body)));
      return new Response(null, { status: 204 });
    }
    return new Response("Not found", { status: 404 });
  }

  async function withStore<T>(work: (store: Awaited<ReturnType<typeof open>>) => Promise<T>): Promise<T> {
    const store = await open();
    try {
      return await work(store);
    } finally {
      store.close();
    }
  }
  await withStore(async (store) => {
    expect(store.writeNotifyOwner, "store.ts remembers whose notifications a phone has").toBeTypeOf("function");
    await store.writeNotifyOwner("maya");
  });

  // A start of Sidequest on this phone, in the installed app or in a browser tab.
  async function visit(installed: boolean, call: { start?: boolean; openTrip?: string } = { start: true }, store = open) {
    let create;
    try {
      ({ createPhoneNotifications: create } = await import("./phone-notifications"));
    } catch (error) {
      return expect.fail(`src/lib/offline/phone-notifications.ts can't be used: ${error}`);
    }
    const notifications = create({ store: open, registration: async () => registration, fetch } as never);
    const { sync } = createSync({
      store,
      fetch,
      now: () => NOW,
      installed: () => installed,
      persist: async () => true,
      cancelNotifications: (personId: string) => notifications.cancel(personId),
    });
    await sync(call);
    await quiet();
  }

  return Object.assign(phone, {
    open,
    withStore,
    fetch,
    registration,
    visit,
    owner: () => withStore((store) => store.readNotifyOwner()),
    savedFor: () => withStore(async (store) => (await store.readState()).personId),
    savedTrips: () => withStore(async (store) => (await store.readTrips()).length),
  });
}

let phone: Awaited<ReturnType<typeof mayasPhone>>;
beforeEach(async () => {
  phone = await mayasPhone();
});

const places = [
  { where: "the installed app", installed: true },
  { where: "a browser tab with nothing saved", installed: false },
];

describe.each(places)("at a start in $where", ({ installed }) => {
  it.each([
    ["nobody is signed in", signedOut],
    ["someone else is signed in", signedInAs("ben")],
  ])("cancels the notifications when %s", async (_, answer) => {
    phone.answer = answer;
    await phone.visit(installed);
    expect(phone.subscribed).toBe(false);
    expect(await phone.owner()).toBeNull();
  });

  // The start after it is answered normally, which shows that only the answer held it back.
  it.each<[string, Answer]>([
    ["that it is still Maya", signedInAs("maya")],
    ["with no connection", () => Promise.reject(new TypeError("Failed to fetch"))],
    ["with a 500", () => json({ error: "broken" }, 500)],
    ["with a 401 page that isn't Sidequest's", () => html(401)],
    ["with a 401 in JSON that isn't Sidequest's", () => json({ error: "unauthorized" }, 401)],
    ["with a web page", () => html()],
    ["with JSON that isn't the list", () => json({ ok: true })],
  ])("keeps them when the answer comes %s", async (_, answer) => {
    phone.answer = answer;
    await phone.visit(installed);
    expect(phone.asked).toEqual(["/saved-trips"]);
    expect(phone.subscribed).toBe(true);
    expect(await phone.owner()).toBe("maya");

    phone.answer = signedOut;
    await phone.visit(installed);
    expect(phone.subscribed).toBe(false);
  });

  it("tries again at the next start when cancelling failed", async () => {
    phone.unsubscribe = async () => {
      throw new Error("the browser is busy");
    };
    await phone.visit(installed);
    expect(phone.unsubscribeCalls).toBe(1);
    expect(await phone.owner()).toBe("maya");

    phone.unsubscribe = async () => true;
    await phone.visit(installed);
    expect(phone.subscribed).toBe(false);
    expect(await phone.owner()).toBeNull();
  });
});

describe("erasing and cancelling", () => {
  beforeEach(() =>
    phone.withStore(async (store) => {
      await store.markReached({ personId: "maya", now: NOW, eraseCount: 0 });
    }),
  );

  it("erases what is saved when cancelling fails", async () => {
    phone.unsubscribe = async () => {
      throw new Error("the browser is busy");
    };
    await phone.visit(true);
    expect(phone.unsubscribeCalls).toBe(1);
    expect(await phone.savedFor()).toBeNull();
  });

  it("cancels when erasing fails", async () => {
    await phone.visit(true, { start: true }, async () => ({
      ...(await phone.open()),
      eraseEverything: () => Promise.reject(new Error("storage is broken")),
    }));
    expect(phone.subscribed).toBe(false);
  });
});

describe("a browser tab with nothing saved", () => {
  it("asks who is signed in only at a start, and only on a phone with notifications, and saves nothing", async () => {
    phone.answer = signedInAs("maya", ["t1"]);
    await phone.visit(false, { openTrip: "t1" });
    expect(phone.asked).toEqual([]);

    await phone.visit(false, { start: true, openTrip: "t1" });
    expect(phone.asked).toEqual(["/saved-trips"]);
    expect(await phone.savedFor()).toBeNull();
    expect(await phone.savedTrips()).toBe(0);

    await phone.withStore((store) => store.clearNotifyOwner("maya"));
    await phone.visit(false, { start: true });
    expect(phone.asked).toEqual(["/saved-trips"]);
  });
});

// The other tests write the owner themselves. Here turning on does, as on the Profile page.
describe("a phone where Maya just turned notifications on", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.stubGlobal("IDBKeyRange", IDBKeyRange);
  });

  it("cancels them in a tab once nobody is signed in", async () => {
    await phone.withStore((store) => store.clearNotifyOwner("maya"));
    phone.subscribed = false;
    vi.stubGlobal("navigator", { serviceWorker: { ready: Promise.resolve(phone.registration) } });
    const { createPhoneNotifications } = await import("./phone-notifications");
    await createPhoneNotifications({
      store: phone.open,
      registration: async () => phone.registration,
      fetch: phone.fetch,
    } as never).turnOn("maya", "BAAA");
    expect(phone.registered).toEqual([{ address: ADDRESS, p256dh: "mayas-key", auth: "mayas-auth" }]);
    expect(phone.subscribed).toBe(true);

    await phone.visit(false);
    expect(phone.subscribed).toBe(false);
    expect(await phone.owner()).toBeNull();
  });
});

// Signing out and deleting the account both go through eraseThen, as it is on a page.
describe("signing out or deleting the account", () => {
  beforeEach(() => {
    vi.stubGlobal("indexedDB", phone.idb);
    vi.stubGlobal("fetch", phone.fetch);
    vi.stubGlobal("window", { fetch: phone.fetch });
    vi.stubGlobal("navigator", { serviceWorker: { getRegistration: async () => phone.registration } });
    // Only the time limit's own clock is replaced; the database keeps running.
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.stubGlobal("IDBKeyRange", IDBKeyRange);
  });

  it("cancels the notifications first, and has Sidequest forget the phone", async () => {
    const atSignOut = await eraseThen(async () => ({ subscribed: phone.subscribed, forgotten: [...phone.forgotten] }));
    expect(atSignOut).toEqual({ subscribed: false, forgotten: [{ address: ADDRESS }] });
    expect(await phone.owner()).toBeNull();
  });

  it("still happens when cancelling fails, and the next start can try again", async () => {
    phone.unsubscribe = async () => {
      throw new Error("the browser is busy");
    };
    await expect(eraseThen(async () => "signed out")).resolves.toBe("signed out");
    expect(phone.unsubscribeCalls).toBe(1);
    expect(await phone.owner()).toBe("maya");
  });

  it.each([
    ["Sidequest never answers", () => void (phone.forget = () => new Promise(() => {})), false],
    ["the browser never answers", () => void (phone.unsubscribe = () => new Promise(() => {})), true],
  ])("still happens after 2 seconds when %s", async (_, hang, subscribed) => {
    hang();
    let signedOut = false;
    const done = eraseThen(async () => {
      signedOut = true;
    });
    await quiet();
    expect(phone.unsubscribeCalls).toBe(1); // one never answering doesn't hold up the other
    expect(phone.forgotten).toEqual([{ address: ADDRESS }]);
    expect(phone.subscribed).toBe(subscribed);

    await vi.advanceTimersByTimeAsync(1999);
    expect(signedOut).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await done;
    expect(signedOut).toBe(true);
  });
});
