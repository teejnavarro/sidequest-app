import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { faceColorIndex } from "@/components/face-color";

// What a phone may fetch to keep for later, and who may fetch it, through the two real routes
// against the real dev database, with made-up people and trips that are deleted afterwards.
// Run with: npm.cmd run test:dev-db
//
// Safety rules (the same as payments.dev-db.test.ts):
// - The address comes from .env.development.local and nowhere else. No fallback: if that
//   file can't be used, the run stops before connecting to anything.
// - Nothing prints the address.
// - Every person this test adds has an id starting with ID_PREFIX, and cleanup removes only
//   their rows, including any left by an earlier run that crashed.
// - Only the sign-in check, the image store and Google's short links are stand-ins.

const ID_PREFIX = "qa-dev-offline-";
const RUN = crypto.randomUUID();
const MAYA = `${ID_PREFIX}maya-${RUN}`; // owns the trips and holds the phone
const ANA = `${ID_PREFIX}ana-${RUN}`; // a friend with payment details
const CHO = `${ID_PREFIX}cho-${RUN}`; // a friend with none
const LEAVER = `${ID_PREFIX}leaver-${RUN}`;
const REMOVED = `${ID_PREFIX}removed-${RUN}`;
const STRANGER = `${ID_PREFIX}stranger-${RUN}`;
const REY = `${ID_PREFIX}rey-${RUN}`; // owns one far-off trip and one that has ended

const SHORT_LINK = "https://maps.app.goo.gl/qa-dev-offline";
const PIN_LINK =
  "https://www.google.com/maps/place/Lagoon+View/@10.7,106.6,17z/data=!3m1!4b1!8m2!3d10.7725!4d106.698!16s";
const COORDINATES_LINK = "https://www.google.com/maps/search/?api=1&query=10.7725%2C106.698";

const mocks = vi.hoisted(() => ({ signedIn: "" }));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ cacheLife: () => {} }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("@/lib/auth", () => ({
  auth: {
    api: {
      getSession: async () => ({
        user: { id: mocks.signedIn, name: "Test", image: null, email: "test@example.test" },
      }),
    },
  },
}));
vi.mock("./blob-store", () => ({
  readImage: async () => ({ stream: new Response(new Uint8Array([0xff, 0xd8, 0xff])).body! }),
  deleteImages: async () => {},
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

describe("the saved copy on the dev database", () => {
  let dbModule: typeof import("./db");
  let trips: typeof import("./trips");
  let schema: typeof import("@/db/trip-schema") & typeof import("@/db/auth-schema");
  let orm: typeof import("drizzle-orm");
  let saigon: string; // MAYA, ANA, CHO and a guest; LEAVER left and REMOVED was removed
  let losAngeles: string; // MAYA alone, ends on the same calendar day as saigon
  let farOff: string; // REY alone

  async function cleanUp() {
    const { db } = dbModule;
    const { like } = orm;
    const mine = `${ID_PREFIX}%`;
    await db.delete(schema.paymentAccount).where(like(schema.paymentAccount.userId, mine));
    await db.delete(schema.trip).where(like(schema.trip.ownerId, mine)); // its rows go with it
    await db.delete(schema.tripMember).where(like(schema.tripMember.userId, mine));
    await db.delete(schema.user).where(like(schema.user.id, mine));
  }

  beforeAll(async () => {
    vi.stubEnv("DATABASE_URL", devDatabaseAddress());
    vi.stubEnv("PREVIEW_DATABASE_URL", "");
    vi.stubEnv("PAYMENT_KEYS", `v1=${randomBytes(32).toString("base64")}`); // made up for this run
    const realFetch = globalThis.fetch;
    vi.stubGlobal("fetch", (input: RequestInfo | URL, init?: RequestInit) =>
      String(input) === SHORT_LINK
        ? Promise.resolve(new Response(null, { status: 302, headers: { location: PIN_LINK } }))
        : realFetch(input, init),
    );
    dbModule = await import("./db");
    trips = await import("./trips");
    schema = {
      ...(await import("@/db/trip-schema")),
      ...(await import("@/db/auth-schema")),
    };
    orm = await import("drizzle-orm");
    const { lockAccountText } = await import("./payment-lock");
    const { db } = dbModule;

    await cleanUp(); // anything left by an earlier crashed run
    await db.insert(schema.user).values(
      Object.entries({
        [MAYA]: "Maya Test",
        [ANA]: "Ana Test",
        [CHO]: "Cho Test",
        [LEAVER]: "Lia Test",
        [REMOVED]: "Rem Test",
        [STRANGER]: "Sol Test",
        [REY]: "Rey Test",
      }).map(([id, name]) => ({ id, name, email: `${id}@example.test`, image: "https://photos.example.test/a" })),
    );

    const input = {
      name: "Saigon barkada",
      startDate: "2027-03-12",
      endDate: "2027-03-15",
      timeZone: "Asia/Ho_Chi_Minh",
      currency: "PHP",
      destination: "Ho Chi Minh City",
    };
    saigon = await trips.createTrip(MAYA, input);
    losAngeles = await trips.createTrip(MAYA, { ...input, timeZone: "America/Los_Angeles" });
    farOff = await trips.createTrip(REY, { ...input, startDate: "2090-01-01", endDate: "2090-01-02" });
    await trips.createTrip(REY, { ...input, startDate: "2020-01-01", endDate: "2020-01-02" });

    const code = (await trips.getInviteCodeForMember(saigon, MAYA))!;
    for (const person of [ANA, CHO, LEAVER, REMOVED]) await trips.joinTripByInviteCode(code, person);
    expect(await trips.leaveTrip(saigon, LEAVER)).toBe("ok");
    const removedSpot = (await trips.listTripMembers(saigon, MAYA)).find((p) => p.id === REMOVED)!.spotId;
    expect(await trips.removeMember(saigon, removedSpot, MAYA)).toBe(true);
    await db.insert(schema.tripMember).values({ tripId: saigon, guestName: "Guest Gus", addedBy: MAYA });

    await db.insert(schema.idea).values({
      id: `${RUN}-idea`,
      tripId: saigon,
      name: "Night market",
      type: "food",
      duration: "short",
      costPerPerson: 500,
      costCurrency: "PHP",
      createdBy: MAYA,
    });
    await db.insert(schema.scheduleItem).values([
      { id: `${RUN}-own`, tripId: saigon, name: "Airport transfer", notes: "Meet at the lobby", day: "2027-03-13", slot: "morning", updatedBy: MAYA },
      { id: `${RUN}-from-idea`, tripId: saigon, ideaId: `${RUN}-idea`, day: "2027-03-12", slot: "time", time: "19:30", updatedBy: ANA },
    ]);

    const by = { tripId: saigon, createdBy: MAYA, updatedBy: ANA };
    const stay = (id: string, startDay: string, address: string) => ({
      ...by, id: `${RUN}-${id}`, kind: "stay", name: "Lagoon View", startDay, endDay: "2027-03-15", address,
    });
    await db.insert(schema.booking).values([
      {
        ...by, id: `${RUN}-flight`, kind: "flight", name: "Cebu Pacific", flightNumber: "5J 5741",
        fromCode: "MNL", fromZone: "Asia/Manila", toName: "Long Thanh", toZone: "Asia/Ho_Chi_Minh",
        startDay: "2027-03-11", startTime: "08:15", endDay: "2027-03-11", endTime: "09:55",
        reference: "QX7RTA", notes: "Two bags", pricePerPerson: 4800, priceCurrency: "PHP",
      },
      stay("pin", "2027-03-11", PIN_LINK),
      stay("short", "2027-03-12", SHORT_LINK),
      stay("coordinates", "2027-03-13", COORDINATES_LINK),
      stay("typed", "2027-03-14", "12 Lagoon Road"),
    ]);

    const account = (id: string, kind: string, bankName: string | null, minute: number, lockedFor = id) => ({
      id: `${RUN}-${id}`,
      userId: ANA,
      kind,
      ...(({ bankName, accountName, number }) => ({ bankName, accountName, accountNumber: number }))(
        lockAccountText(`${RUN}-${lockedFor}`, { bankName, accountName: "Ana Test", number: "001234567890" }),
      ),
      createdAt: new Date(Date.UTC(2027, 0, 1, 0, minute)),
    });
    await db.insert(schema.paymentAccount).values([
      { ...account("gcash", "gcash", null, 1), qrPath: "qr/made-up.jpg" },
      account("bank", "bank", "BDO", 2),
      account("damaged", "bank", "BPI", 3, "another-account"), // can't be unlocked
    ]);
    // Maya's own details never belong in her own copy.
    await db.insert(schema.paymentAccount).values({ ...account("own", "gcash", null, 4), userId: MAYA });
  });

  afterAll(async () => {
    if (!dbModule) return;
    await cleanUp();
    const { like } = orm;
    const { db } = dbModule;
    const mine = `${ID_PREFIX}%`;
    expect(await db.select().from(schema.user).where(like(schema.user.id, mine))).toEqual([]);
    expect(await db.select().from(schema.trip).where(like(schema.trip.ownerId, mine))).toEqual([]);
    expect(await db.select().from(schema.paymentAccount).where(like(schema.paymentAccount.userId, mine))).toEqual([]);
  });

  async function getCopy(tripId: string, as: string): Promise<Response> {
    let route;
    try {
      route = await import("@/app/trips/[tripId]/saved-copy/route");
    } catch (error) {
      return expect.fail(`the saved-copy route can't be loaded: ${error}`);
    }
    mocks.signedIn = as;
    return route.GET(new Request(`http://localhost/trips/${tripId}/saved-copy`), {
      params: Promise.resolve({ tripId }),
    });
  }

  async function currentTrips(userId: string, now: string): Promise<string[]> {
    if (!trips.listCurrentTripIds) return expect.fail("src/lib/trips.ts has no listCurrentTripIds yet");
    return [...(await trips.listCurrentTripIds(userId, new Date(now)))].sort();
  }

  it("gives a member exactly the approved fields, for the people in the trip now", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const response = await getCopy(saigon, MAYA);
    error.mockRestore();
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff");

    const stay = (id: string, day: string, link: string, address: string | null, nights: number) => ({
      id: `${RUN}-${id}`,
      kind: "stay",
      name: "Lagoon View",
      checkIn: { day, time: null },
      checkOut: { day: "2027-03-15", time: null },
      nights,
      address,
      link,
      reference: null,
      notes: null,
    });
    expect(await response.json()).toStrictEqual({
      format: 1,
      personId: MAYA,
      trip: {
        id: saigon,
        name: "Saigon barkada",
        destination: "Ho Chi Minh City",
        startDate: "2027-03-12",
        endDate: "2027-03-15",
        timeZone: "Asia/Ho_Chi_Minh",
        schedule: [
          { id: `${RUN}-from-idea`, name: "Night market", ideaType: "food", fromIdea: true, notes: null, day: "2027-03-12", slot: "time", time: "19:30", lastChangedBy: "Ana" },
          { id: `${RUN}-own`, name: "Airport transfer", ideaType: null, fromIdea: false, notes: "Meet at the lobby", day: "2027-03-13", slot: "morning", time: null, lastChangedBy: "Maya" },
        ],
        bookings: [
          {
            id: `${RUN}-flight`,
            kind: "flight",
            airline: "Cebu Pacific",
            flightNumber: "5J 5741",
            from: { code: "MNL", label: "MNL", place: "Manila", zone: "Asia/Manila", day: "2027-03-11", time: "08:15" },
            to: { code: null, label: "Long Thanh", place: expect.any(String), zone: "Asia/Ho_Chi_Minh", day: "2027-03-11", time: "09:55" },
            durationMinutes: 160,
            reference: "QX7RTA",
            notes: "Two bags",
          },
          // Words from the link, never its pin.
          stay("pin", "2027-03-11", PIN_LINK, "Lagoon View", 4),
          stay("short", "2027-03-12", SHORT_LINK, "Lagoon View", 3),
          stay("coordinates", "2027-03-13", COORDINATES_LINK, null, 2),
          stay("typed", "2027-03-14", "https://www.google.com/maps/search/?api=1&query=12%20Lagoon%20Road", "12 Lagoon Road", 1),
        ],
        friends: [
          {
            firstName: "Ana",
            color: faceColorIndex(ANA),
            accounts: [
              { kind: "gcash", bankName: null, accountName: "Ana Test", number: "001234567890", qr: `/profile/payment-details/${RUN}-gcash/qr` },
              { kind: "bank", bankName: "BDO", accountName: "Ana Test", number: "001234567890", qr: null },
              { kind: "bank", bankName: null, accountName: null, number: null, qr: null },
            ],
          },
          { firstName: "Cho", color: faceColorIndex(CHO), accounts: [] },
        ],
      },
    });
  });

  it.each([
    ["a stranger", STRANGER],
    ["someone who left", LEAVER],
    ["someone who was removed", REMOVED],
  ])("gives %s the same not found as a missing trip, and no trip id", async (_, person) => {
    const refused = await getCopy(saigon, person);
    const missing = await getCopy(`${ID_PREFIX}no-such-trip`, person);
    expect(refused.status).toBe(404);
    expect(await refused.text()).toBe(await missing.text());
    expect([...refused.headers].sort()).toEqual([...missing.headers].sort());
    expect(await currentTrips(person, "2027-03-01T00:00:00Z")).toEqual([]);
    expect(await currentTrips(ANA, "2027-03-01T00:00:00Z")).toEqual([saigon]);
  });

  it("lists a trip through its last day in the trip's own time zone", async () => {
    // Both trips end on March 15. That day is over at 17:00 UTC in Ho Chi Minh City, and only at
    // 07:00 UTC on the 16th in Los Angeles.
    const both = [saigon, losAngeles].sort();
    expect(await currentTrips(MAYA, "2027-03-15T16:59:00Z")).toEqual(both);
    expect(await currentTrips(MAYA, "2027-03-15T17:00:00Z")).toEqual([losAngeles]);
    expect(await currentTrips(MAYA, "2027-03-16T06:59:00Z")).toEqual([losAngeles]);
    expect(await currentTrips(MAYA, "2027-03-16T07:00:00Z")).toEqual([]);
  });

  it("tells a phone who is signed in and which of their trips to keep, never cached", async () => {
    let route;
    try {
      route = await import("@/app/saved-trips/route");
    } catch (error) {
      return expect.fail(`the saved-trips route can't be loaded: ${error}`);
    }
    mocks.signedIn = REY;
    const response = await (route.GET as (request: Request) => Promise<Response>)(
      new Request("http://localhost/saved-trips"),
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toStrictEqual({ personId: REY, tripIds: [farOff] });
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff");
  });
});
