import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// Whose phone a registration is, through the real route against the real dev database, with
// made-up people who are deleted afterwards. Run with: npm.cmd run test:dev-db
//
// Safety rules (the same as payments.dev-db.test.ts):
// - The address comes from .env.development.local and nowhere else. No fallback: if that
//   file can't be used, the run stops before connecting to anything.
// - Nothing prints the address.
// - Every row this test adds belongs to an id starting with ID_PREFIX, and cleanup removes only
//   those rows, including any left by an earlier run that crashed.
// - Only the sign-in check is a stand-in.

const ID_PREFIX = "qa-dev-phones-";
const RUN = crypto.randomUUID();
const ANA = `${ID_PREFIX}ana-${RUN}`;
const BEN = `${ID_PREFIX}ben-${RUN}`;

const mocks = vi.hoisted(() => ({ signedIn: "" }));

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("@/lib/auth", () => ({
  auth: { api: { getSession: async () => ({ user: { id: mocks.signedIn, name: "Test", image: null } }) } },
}));

function devDatabaseAddress(): string {
  let address: string | undefined;
  try {
    address = parseEnv(readFileSync(".env.development.local", "utf8")).DATABASE_URL;
  } catch {
    throw new Error("Stopped: could not load .env.development.local. Nothing was contacted.");
  }
  if (!address || !URL.canParse(address)) {
    throw new Error("Stopped: no usable DATABASE_URL in .env.development.local. Nothing was contacted.");
  }
  return address;
}

const phone = (name: string, filler: number) => ({
  address: `https://fcm.googleapis.com/fcm/send/${ID_PREFIX}${name}-${RUN}`,
  p256dh: Buffer.concat([Buffer.from([4]), Buffer.alloc(64, filler)]).toString("base64url"),
  auth: Buffer.alloc(16, filler).toString("base64url"),
});

describe("registering a phone on the dev database", () => {
  let dbModule: typeof import("./db");
  let schema: typeof import("@/db/trip-schema") & typeof import("@/db/auth-schema");
  let orm: typeof import("drizzle-orm");

  async function cleanUp() {
    const { db } = dbModule;
    const mine = `${ID_PREFIX}%`;
    if (schema.pushPhone) await db.delete(schema.pushPhone).where(orm.like(schema.pushPhone.userId, mine));
    await db.delete(schema.user).where(orm.like(schema.user.id, mine));
  }

  beforeAll(async () => {
    vi.stubEnv("DATABASE_URL", devDatabaseAddress());
    vi.stubEnv("PREVIEW_DATABASE_URL", "");
    dbModule = await import("./db");
    schema = {
      ...(await import("@/db/trip-schema")),
      ...(await import("@/db/auth-schema")),
    };
    orm = await import("drizzle-orm");
    await cleanUp(); // anything left by an earlier crashed run
    await dbModule.db
      .insert(schema.user)
      .values([ANA, BEN].map((id) => ({ id, name: "Test", email: `${id}@example.test` })));
  });

  afterAll(async () => {
    if (!dbModule) return;
    await cleanUp();
    expect(await dbModule.db.select().from(schema.user).where(orm.like(schema.user.id, `${ID_PREFIX}%`))).toEqual([]);
  });

  beforeEach(async () => {
    expect(schema.pushPhone, "trip-schema.ts has the phones").toBeDefined();
    await dbModule.db.delete(schema.pushPhone).where(orm.like(schema.pushPhone.userId, `${ID_PREFIX}%`));
  });

  async function ask(method: "POST" | "DELETE", person: string, body: unknown) {
    let route;
    try {
      route = await import("@/app/profile/phone/route");
    } catch (error) {
      return expect.fail(`src/app/profile/phone/route.ts can't be loaded: ${error}`);
    }
    mocks.signedIn = person;
    const response = await route[method](
      new Request("http://localhost/profile/phone", {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }),
    );
    return response.status;
  }

  const registered = async () =>
    dbModule.db
      .select({
        userId: schema.pushPhone.userId,
        address: schema.pushPhone.address,
        p256dh: schema.pushPhone.p256dh,
        auth: schema.pushPhone.auth,
      })
      .from(schema.pushPhone)
      .where(orm.like(schema.pushPhone.userId, `${ID_PREFIX}%`))
      .orderBy(schema.pushPhone.address);

  it("registers a phone for the person signed in, whoever the request names", async () => {
    expect(await ask("POST", ANA, { ...phone("shared", 7), userId: BEN })).toBe(204);
    expect(await registered()).toEqual([{ userId: ANA, ...phone("shared", 7) }]);
  });

  it("moves a phone that is already known to the person signed in on it now, with its new keys", async () => {
    await ask("POST", ANA, phone("shared", 7));
    expect(await ask("POST", BEN, phone("shared", 8))).toBe(204);
    expect(await registered()).toEqual([{ userId: BEN, ...phone("shared", 8) }]);
  });

  it("lets a person forget their own phone only, and only that one", async () => {
    await ask("POST", ANA, phone("anas", 7));
    await ask("POST", ANA, phone("anas-tablet", 7));
    await ask("DELETE", BEN, { address: phone("anas", 7).address });
    expect(await registered()).toHaveLength(2);
    expect(await ask("DELETE", ANA, { address: phone("anas", 7).address })).toBe(204);
    expect(await registered()).toEqual([{ userId: ANA, ...phone("anas-tablet", 7) }]);
  });

  it("refuses an address that isn't a push service's, and saves nothing", async () => {
    expect(await ask("POST", ANA, { ...phone("shared", 7), address: "https://example.com/push" })).toBe(400);
    expect(await registered()).toEqual([]);
  });
});
