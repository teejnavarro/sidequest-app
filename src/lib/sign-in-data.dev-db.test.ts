import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

// Runs scripts/empty-sign-in-data.mjs, the way a person starts it, against the real dev
// database. Run with: npm.cmd run test:dev-db
//
// Safety rules (the same as costs.dev-db.test.ts):
// - The address comes from .env.development.local and nowhere else. No fallback: if that
//   file can't be used, the run stops before connecting to anything.
// - Nothing prints the address.
// - Every user, session and account this test adds has an id starting with ID_PREFIX, and
//   cleanup removes only those rows, including any left by an earlier run that crashed.
// - The script itself empties the same fields on every dev row. That is its job, and the dev
//   database is meant to have them empty.

vi.mock("server-only", () => ({}));

const ENV_FILE = ".env.development.local";
const ID_PREFIX = "qa-dev-signin-";
const RUN = crypto.randomUUID();
const PERSON = `${ID_PREFIX}person-${RUN}`;
const OLD = new Date("2026-11-01T02:03:04.000Z");
const LATER = new Date("2027-11-01T02:03:04.000Z");

function devDatabaseAddress(): string {
  let address: string | undefined;
  try {
    address = parseEnv(readFileSync(ENV_FILE, "utf8")).DATABASE_URL;
  } catch {
    throw new Error(`Stopped: could not load ${ENV_FILE}. Nothing was contacted.`);
  }
  if (!address || !URL.canParse(address)) {
    throw new Error(`Stopped: no usable DATABASE_URL in ${ENV_FILE}. Nothing was contacted.`);
  }
  return address;
}

// The file is named outright, so a DB_ENV_FILE left set in the terminal can't send this elsewhere.
function runScript(...args: string[]) {
  return spawnSync(process.execPath, ["scripts/empty-sign-in-data.mjs", ...args], {
    env: { ...process.env, DB_ENV_FILE: ENV_FILE },
    encoding: "utf8",
    timeout: 30_000,
  }).status;
}

describe("emptying old sign-in data on the dev database", () => {
  let db: typeof import("./db").db;
  let schema: typeof import("@/db/auth-schema");
  let orm: typeof import("drizzle-orm");

  const cleanUp = () => db.delete(schema.user).where(orm.like(schema.user.id, `${ID_PREFIX}%`));

  async function savedRows() {
    const { session, account } = schema;
    return {
      sessions: await db.select().from(session).where(orm.eq(session.userId, PERSON)).orderBy(session.id),
      accounts: await db.select().from(account).where(orm.eq(account.userId, PERSON)).orderBy(account.id),
    };
  }

  beforeAll(async () => {
    vi.stubEnv("DATABASE_URL", devDatabaseAddress());
    vi.stubEnv("PREVIEW_DATABASE_URL", "");
    ({ db } = await import("./db"));
    schema = await import("@/db/auth-schema");
    orm = await import("drizzle-orm");

    await cleanUp(); // sessions and accounts go with the user
    await db.insert(schema.user).values({ id: PERSON, name: "Maya Test", email: `${PERSON}@example.test` });
    const session = { userId: PERSON, expiresAt: LATER, createdAt: OLD, updatedAt: OLD };
    await db.insert(schema.session).values([
      { ...session, id: `${PERSON}-1`, token: `${PERSON}-1`, ipAddress: "203.0.113.7", userAgent: "Test phone" },
      { ...session, id: `${PERSON}-2`, token: `${PERSON}-2`, ipAddress: null, userAgent: "Test phone" },
    ]);
    const account = {
      userId: PERSON,
      providerId: "google",
      scope: "openid,email,profile",
      password: "made-up-kept-value",
      createdAt: OLD,
      updatedAt: OLD,
    };
    await db.insert(schema.account).values([
      {
        ...account,
        id: `${PERSON}-1`,
        accountId: `${PERSON}-1`,
        accessToken: "made-up-access",
        refreshToken: "made-up-refresh",
        idToken: "made-up-id-token",
        accessTokenExpiresAt: LATER,
        refreshTokenExpiresAt: LATER,
      },
      { ...account, id: `${PERSON}-2`, accountId: `${PERSON}-2`, idToken: "made-up-id-token" },
    ]);
  }, 60_000);

  afterAll(async () => {
    if (db) await cleanUp();
    vi.unstubAllEnvs();
  }, 60_000);

  it("changes nothing when counting, and with --apply empties only the seven fields", async () => {
    const before = await savedRows();
    expect([before.sessions.length, before.accounts.length]).toEqual([2, 2]);

    const counted = runScript();
    expect(await savedRows()).toEqual(before);

    const applied = runScript("--apply");
    expect(await savedRows()).toEqual({
      sessions: before.sessions.map((row) => ({ ...row, ipAddress: null, userAgent: null })),
      accounts: before.accounts.map((row) => ({
        ...row,
        accessToken: null,
        refreshToken: null,
        idToken: null,
        accessTokenExpiresAt: null,
        refreshTokenExpiresAt: null,
      })),
    });
    expect({ counted, applied }).toEqual({ counted: 0, applied: 0 });
  }, 90_000);
});
