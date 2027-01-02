import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

// Who may mute a trip, and what switching a kind changes, against the real dev database, with
// made-up people and a trip that are deleted afterwards. Run with: npm.cmd run test:dev-db
//
// Safety rules (the same as payments.dev-db.test.ts):
// - The address comes from .env.development.local and nowhere else. No fallback: if that
//   file can't be used, the run stops before connecting to anything.
// - Nothing prints the address.
// - Every row this test adds belongs to an id starting with ID_PREFIX, and cleanup removes only
//   those rows, including any left by an earlier run that crashed.

vi.mock("server-only", () => ({}));

const ID_PREFIX = "qa-dev-mute-";
const RUN = crypto.randomUUID();
const ANA = `${ID_PREFIX}ana-${RUN}`; // owns the trip
const BEN = `${ID_PREFIX}ben-${RUN}`;
const LEAVER = `${ID_PREFIX}leaver-${RUN}`;
const STRANGER = `${ID_PREFIX}stranger-${RUN}`;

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

describe("the switches on the dev database", () => {
  let dbModule: typeof import("./db");
  let trips: typeof import("./trips");
  let schema: typeof import("@/db/trip-schema") & typeof import("@/db/auth-schema");
  let orm: typeof import("drizzle-orm");
  let tripId: string;
  let otherTrip: string;

  async function cleanUp() {
    const { db } = dbModule;
    await db.delete(schema.notifySetting).where(orm.like(schema.notifySetting.userId, `${ID_PREFIX}%`));
    await db.delete(schema.trip).where(orm.like(schema.trip.ownerId, `${ID_PREFIX}%`)); // its spots go with it
    await db.delete(schema.user).where(orm.like(schema.user.id, `${ID_PREFIX}%`));
  }

  beforeAll(async () => {
    vi.stubEnv("DATABASE_URL", devDatabaseAddress());
    vi.stubEnv("PREVIEW_DATABASE_URL", "");
    dbModule = await import("./db");
    trips = await import("./trips");
    schema = {
      ...(await import("@/db/trip-schema")),
      ...(await import("@/db/auth-schema")),
    };
    orm = await import("drizzle-orm");
    const { db } = dbModule;
    await cleanUp(); // anything left by an earlier crashed run
    await db
      .insert(schema.user)
      .values([ANA, BEN, LEAVER, STRANGER].map((id) => ({ id, name: "Test", email: `${id}@example.test` })));
    const input = {
      name: "Saigon barkada",
      startDate: "2027-05-08",
      endDate: "2027-05-12",
      timeZone: "Asia/Ho_Chi_Minh",
      currency: "PHP",
      destination: null,
    };
    tripId = await trips.createTrip(ANA, input);
    otherTrip = await trips.createTrip(ANA, input);
    await db.insert(schema.tripMember).values([
      { tripId, userId: BEN, leftAt: null },
      { tripId, userId: LEAVER, leftAt: new Date() },
      { tripId: otherTrip, userId: BEN, leftAt: null },
    ]);
  });

  afterAll(async () => {
    if (!dbModule) return;
    await cleanUp();
    expect(await dbModule.db.select().from(schema.user).where(orm.like(schema.user.id, `${ID_PREFIX}%`))).toEqual([]);
  });

  // The spots that are muted, as "who in which trip".
  async function muted() {
    const rows = await dbModule.db
      .select({ userId: schema.tripMember.userId, tripId: schema.tripMember.tripId })
      .from(schema.tripMember)
      .where(orm.and(orm.inArray(schema.tripMember.tripId, [tripId, otherTrip]), orm.eq(schema.tripMember.muted, true)));
    return rows;
  }

  it("changes a member's own spot in that trip only, and refuses a stranger and someone who left", async () => {
    expect(trips.setTripMuted, "trips.ts can mute a trip").toBeTypeOf("function");
    expect(await trips.setTripMuted(tripId, STRANGER, true)).toBe(false);
    expect(await trips.setTripMuted(tripId, LEAVER, true)).toBe(false);
    expect(await muted()).toEqual([]);

    expect(await trips.setTripMuted(tripId, BEN, true)).toBe(true);
    expect(await muted()).toEqual([{ userId: BEN, tripId }]);

    expect(await trips.setTripMuted(tripId, BEN, false)).toBe(true);
    expect(await muted()).toEqual([]);
  });

  it("changes one kind for one person, and leaves the other kinds as they were", async () => {
    const { getNotifySettings, setNotifyKind } = await import("./notify-settings");
    const defaults = {
      costs: true,
      payments: true,
      replies: true,
      feedback: true,
      bookings: false,
      schedule: false,
      ideas: false,
      approvals: false,
      people: false,
    };
    await setNotifyKind(BEN, "costs", false); // his first switch, so there was no row yet
    expect(await getNotifySettings(BEN)).toEqual({ ...defaults, costs: false });

    await setNotifyKind(BEN, "ideas", true);
    expect(await getNotifySettings(BEN)).toEqual({ ...defaults, costs: false, ideas: true });
    expect(await getNotifySettings(ANA)).toEqual(defaults);
  });
});
