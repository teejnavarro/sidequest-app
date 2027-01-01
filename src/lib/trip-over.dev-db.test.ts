import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import * as tripDates from "./trip-dates";
import { TIME_ZONES } from "./trip-options";
import { wallClockToInstant } from "./zoned-time";

// When a trip counts as over, asked of the real dev database and of the "Trip's over" tag, for
// every time zone a trip can have. Made-up rows, deleted afterwards. Run with: npm.cmd run test:dev-db
//
// Safety rules (the same as trips.dev-db.test.ts):
// - The address comes from .env.development.local and nowhere else. No fallback: if that
//   file can't be used, the run stops before connecting to anything.
// - Nothing prints the address.
// - Every row this test adds has an id starting with ID_PREFIX, and cleanup removes only
//   those rows, including any left by an earlier run that crashed.

vi.mock("server-only", () => ({}));

const ID_PREFIX = "qa-dev-finished-zone-";
const RUN = crypto.randomUUID();
const OWNER = `${ID_PREFIX}owner-${RUN}`;

// The US clocks change early on the last day, so the offset at its end isn't the one it began with.
const START = "2027-03-12";
const END = "2027-03-14";
const NEXT_DAY = "2027-03-15";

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

describe("when a trip is over, on the dev database", () => {
  let dbModule: typeof import("./db");
  let ideas: typeof import("./ideas");
  let schema: typeof import("@/db/trip-schema") & typeof import("@/db/auth-schema");
  let orm: typeof import("drizzle-orm");

  const tripIdFor = (zone: string) => `${ID_PREFIX}${zone}-${RUN}`;

  async function cleanUp() {
    const { db } = dbModule;
    const { like } = orm;
    await db.delete(schema.trip).where(like(schema.trip.ownerId, `${ID_PREFIX}%`));
    await db.delete(schema.user).where(like(schema.user.id, `${ID_PREFIX}%`));
  }

  beforeAll(async () => {
    vi.stubEnv("DATABASE_URL", devDatabaseAddress());
    vi.stubEnv("PREVIEW_DATABASE_URL", "");
    dbModule = await import("./db");
    ideas = await import("./ideas");
    schema = {
      ...(await import("@/db/trip-schema")),
      ...(await import("@/db/auth-schema")),
    };
    orm = await import("drizzle-orm");

    await cleanUp();
    await dbModule.db.insert(schema.user).values({ id: OWNER, name: "Maya Test", email: `${OWNER}@example.test` });
    await dbModule.db.insert(schema.trip).values(
      TIME_ZONES.map(({ value }) => ({
        id: tripIdFor(value),
        name: "Zone trip",
        startDate: START,
        endDate: END,
        timeZone: value,
        currency: "PHP",
        ownerId: OWNER,
      })),
    );
  });

  afterAll(async () => {
    if (!dbModule) return;
    await cleanUp();
    const { like } = orm;
    const { db } = dbModule;
    expect(await db.select().from(schema.trip).where(like(schema.trip.ownerId, `${ID_PREFIX}%`))).toEqual([]);
    expect(await db.select().from(schema.user).where(like(schema.user.id, `${ID_PREFIX}%`))).toEqual([]);
  });

  it.each([
    ["still open one second before midnight after its last day", -1000, false],
    ["over at midnight after its last day", 0, true],
  ])("is %s in every zone, for the database and for the tag alike", async (_label, offset, over) => {
    expect(tripDates.isTripOverAt).toBeTypeOf("function");
    expect(ideas.planOpen).toBeTypeOf("function");

    const moments = TIME_ZONES.map(({ value: zone }) => ({
      zone,
      now: new Date(wallClockToInstant(NEXT_DAY, "00:00", zone).getTime() + offset),
    }));
    const { db } = dbModule;
    const [first, ...rest] = moments.map(({ zone, now }) =>
      db
        .select({ id: schema.trip.id })
        .from(schema.trip)
        .where(orm.and(orm.eq(schema.trip.id, tripIdFor(zone)), ideas.planOpen(tripIdFor(zone), now))),
    );
    const openRows = await db.batch([first, ...rest]);

    const answers = moments.map(({ zone, now }, index) => ({
      zone,
      database: openRows[index].length === 0,
      code: tripDates.isTripOverAt({ endDate: END, timeZone: zone }, now),
      tag: tripDates.tripTimeLabel(START, END, tripDates.todayInZone(zone, now)) === "Trip's over",
    }));
    expect(answers).toEqual(
      TIME_ZONES.map(({ value: zone }) => ({ zone, database: over, code: over, tag: over })),
    );
  });
});
