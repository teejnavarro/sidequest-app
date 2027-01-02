import { beforeEach, expect, it, vi } from "vitest";

// Nobody can register or forget a phone without being signed in.
// src/lib/push-phones.dev-db.test.ts covers what happens when someone is.

const mocks = vi.hoisted(() => ({ getSession: vi.fn(), queries: [] as string[] }));

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("@/lib/auth", () => ({ auth: { api: { getSession: mocks.getSession } } }));
// The real query builder over a stand-in that only notes what it was asked.
vi.mock("@/lib/db", async () => {
  const { drizzle } = await import("drizzle-orm/neon-http");
  const client = async (sql: string) => {
    mocks.queries.push(sql);
    return { rows: [], fields: [], rowCount: 0 };
  };
  return { db: drizzle(client as never) };
});

const phone = {
  address: "https://fcm.googleapis.com/fcm/send/abc",
  p256dh: Buffer.concat([Buffer.from([4]), Buffer.alloc(64, 7)]).toString("base64url"),
  auth: Buffer.alloc(16, 9).toString("base64url"),
};

beforeEach(() => {
  vi.resetAllMocks();
  mocks.queries.length = 0;
});

it.each(["POST", "DELETE"] as const)("answers 401 to a %s when nobody is signed in, and changes nothing", async (method) => {
  mocks.getSession.mockResolvedValue(null);
  let route;
  try {
    route = await import("./route");
  } catch (error) {
    return expect.fail(`src/app/profile/phone/route.ts can't be loaded: ${error}`);
  }
  const response = await route[method](
    new Request("http://localhost/profile/phone", {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(phone),
    }),
  );
  expect(response.status).toBe(401);
  expect(mocks.queries).toEqual([]);
});
