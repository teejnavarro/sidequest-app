import { readFileSync } from "node:fs";
import { expect, it, vi } from "vitest";

// The notification part of public/sw.js, run as it is with a stand-in for the browser around it.
//
// A choice the spec leaves open, so the build should match it: the message is JSON with what
// messageFor gives, { title, line, url }.

const SITE = "https://sidequest.test";

type Shown = { title: string; options: Record<string, unknown> };
type Handler = (event: Record<string, unknown>) => void;

function startWorker(openWindows: string[] = []) {
  const handlers = new Map<string, Handler>();
  const shown: Shown[] = [];
  const opened: string[] = [];
  const focused: string[] = [];
  const clients = {
    claim: async () => {},
    matchAll: async () =>
      openWindows.map((url) => ({ url, type: "window", focus: async () => void focused.push(url) })),
    openWindow: async (url: string) => void opened.push(new URL(url, SITE).href),
  };
  const self = {
    location: new URL(`${SITE}/sw.js?v=test`),
    addEventListener: (type: string, handler: Handler) => void handlers.set(type, handler),
    skipWaiting: async () => {},
    clients,
    registration: {
      scope: `${SITE}/`,
      showNotification: async (title: string, options: Record<string, unknown> = {}) => void shown.push({ title, options }),
    },
  };
  new Function("self", "clients", readFileSync("public/sw.js", "utf8"))(self, clients);

  // Gives the worker an event and waits for the work it asked the browser to wait for.
  async function give(type: string, event: Record<string, unknown>) {
    const handler = handlers.get(type);
    if (!handler) return expect.fail(`public/sw.js doesn't listen for "${type}"`);
    const work: unknown[] = [];
    handler({ ...event, waitUntil: (promise: unknown) => void work.push(promise) });
    await Promise.all(work);
  }

  return {
    shown,
    opened,
    focused,
    push: (body: string | null) =>
      give("push", { data: body === null ? null : { text: () => body, json: () => JSON.parse(body) } }),
    // Taps the notification the worker showed last. Returns whether it was closed.
    async tap() {
      const { title, options } = shown.at(-1)!;
      const close = vi.fn();
      await give("notificationclick", { action: "", notification: { title, data: null, ...options, close } });
      return close.mock.calls.length > 0;
    },
  };
}

const message = (url: string) => JSON.stringify({ title: "Saigon barkada", line: "Ben added Dinner", url });

it("shows one notification with the trip's name, the line and Sidequest's icons", async () => {
  const worker = startWorker();
  await worker.push(message("/trips/t1/costs/c1"));
  expect(worker.shown).toHaveLength(1);
  expect(worker.shown[0]).toMatchObject({
    title: "Saigon barkada",
    options: { body: "Ben added Dinner", icon: "/icons/icon-192.png", badge: "/icons/badge-96.png" },
  });
});

// A browser takes the permission away from a site that gets a message and shows nothing.
it.each([
  ["isn't JSON", "not a message"],
  ["is empty", null],
  ["is JSON without the words", "null"],
])("still shows one notification, named Sidequest, when the message %s, and a tap opens My trips", async (_, body) => {
  const worker = startWorker();
  await worker.push(body);
  expect(worker.shown.map(({ title, options }) => [title, options.body ?? ""])).toEqual([["Sidequest", ""]]);
  await worker.tap();
  expect(worker.opened).toEqual([`${SITE}/trips`]);
});

it.each([
  ["the page it is about", "/trips/t1/bookings#booking-b1", "/trips/t1/bookings#booking-b1"],
  ["My trips instead of another site", "https://evil.test/trips", "/trips"],
  ["My trips instead of another site without its https:", "//evil.test/trips", "/trips"],
  ["My trips instead of a script", "javascript:alert(1)", "/trips"],
])("opens %s and closes the notification", async (_, url, opens) => {
  const worker = startWorker();
  await worker.push(message(url));
  expect(await worker.tap()).toBe(true);
  expect(worker.opened).toEqual([SITE + opens]);
});

it("goes to a window that already shows the page, and leaves a window on another page alone", async () => {
  const there = startWorker([`${SITE}/trips/t1/costs/new`, `${SITE}/trips/t1/costs/c1`]);
  await there.push(message("/trips/t1/costs/c1"));
  await there.tap();
  expect(there.focused).toEqual([`${SITE}/trips/t1/costs/c1`]);
  expect(there.opened).toEqual([]);

  const elsewhere = startWorker([`${SITE}/trips/t1/costs/new`]);
  await elsewhere.push(message("/trips/t1/costs/c1"));
  await elsewhere.tap();
  expect(elsewhere.focused).toEqual([]);
  expect(elsewhere.opened).toEqual([`${SITE}/trips/t1/costs/c1`]);
});
