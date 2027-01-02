import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { dayFromToday } from "@/test/days";
import { validateBookingInput, type BookingInput } from "./booking-input";

// Runs the bookings privacy layer against the real dev database, with made-up people and
// trips that are deleted afterwards. Run with: npm.cmd run test:dev-db
//
// Safety rules (the same as schedule.dev-db.test.ts):
// - The address comes from .env.development.local and nowhere else. No fallback: if that
//   file can't be used, the run stops before connecting to anything.
// - Nothing prints the address.
// - Every row this test adds has an id starting with ID_PREFIX, and cleanup removes only
//   those rows, including any left by an earlier run that crashed.

vi.mock("server-only", () => ({}));

const ID_PREFIX = "qa-dev-bookings-";
const RUN = crypto.randomUUID();
const OWNER = `${ID_PREFIX}owner-${RUN}`;
const MEMBER = `${ID_PREFIX}member-${RUN}`;
const STRANGER = `${ID_PREFIX}stranger-${RUN}`;
const LEAVER = `${ID_PREFIX}leaver-${RUN}`;
const OWNER_TWO = `${ID_PREFIX}owner-two-${RUN}`;

// The trip's four days, counted from today so the trip is never over.
const [DAY_1, DAY_2, DAY_3, DAY_4] = [10, 11, 12, 13].map(dayFromToday);

const tripInput = {
  name: "Saigon long weekend",
  startDate: DAY_1,
  endDate: DAY_4,
  timeZone: "Asia/Ho_Chi_Minh",
  currency: "PHP",
  destination: null,
};

function input(raw: Record<string, unknown>): BookingInput {
  const result = validateBookingInput(raw, tripInput);
  if (!result.ok) throw new Error(`test input refused: ${JSON.stringify(result.errors)}`);
  return result.value;
}

const flight = input({
  kind: "flight",
  name: "Cebu Pacific",
  flightNumber: "5J 5741",
  fromAirport: "MNL",
  toAirport: "SGN",
  startDay: DAY_1,
  startTime: "08:15",
  endDay: DAY_1,
  endTime: "09:55",
  reference: "QX7RTA",
  pricePerPerson: "4,800",
});

const stay = input({
  kind: "stay",
  name: "Lagoon View Cottages",
  link: "https://maps.app.goo.gl/abc",
  startDay: DAY_1,
  startTime: "14:00",
  endDay: DAY_4,
  endTime: "",
});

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

describe("bookings privacy layer on the dev database", () => {
  let dbModule: typeof import("./db");
  let trips: typeof import("./trips");
  let bookings: typeof import("./bookings");
  let costs: typeof import("./costs");
  let schema: typeof import("@/db/trip-schema") & typeof import("@/db/auth-schema");
  let orm: typeof import("drizzle-orm");
  let tripA: string; // owned by OWNER; MEMBER is a member, LEAVER joined and left
  let tripB: string; // a different group, owned by OWNER_TWO

  async function cleanUp() {
    const { db } = dbModule;
    const { like, or } = orm;
    // Costs, then bookings: they point at test users without a cascade.
    await db.delete(schema.cost).where(like(schema.cost.createdBy, `${ID_PREFIX}%`));
    await db
      .delete(schema.booking)
      .where(or(like(schema.booking.createdBy, `${ID_PREFIX}%`), like(schema.booking.updatedBy, `${ID_PREFIX}%`)));
    await db.delete(schema.trip).where(like(schema.trip.ownerId, `${ID_PREFIX}%`));
    await db.delete(schema.tripMember).where(like(schema.tripMember.userId, `${ID_PREFIX}%`));
    await db.delete(schema.user).where(like(schema.user.id, `${ID_PREFIX}%`));
  }

  beforeAll(async () => {
    vi.stubEnv("DATABASE_URL", devDatabaseAddress());
    vi.stubEnv("PREVIEW_DATABASE_URL", "");
    dbModule = await import("./db");
    trips = await import("./trips");
    bookings = await import("./bookings");
    costs = await import("./costs");
    schema = {
      ...(await import("@/db/trip-schema")),
      ...(await import("@/db/auth-schema")),
    };
    orm = await import("drizzle-orm");

    await cleanUp(); // rows left by an earlier run that crashed
    await dbModule.db.insert(schema.user).values(
      [OWNER, MEMBER, STRANGER, LEAVER, OWNER_TWO].map((id, index) => ({
        id,
        name: ["Maya Test", "Ben Test", "Cho Test", "Lea Test", "Rey Test"][index],
        email: `${id}@example.test`,
      })),
    );
    tripA = await trips.createTrip(OWNER, tripInput);
    tripB = await trips.createTrip(OWNER_TWO, { ...tripInput, name: "Another group" });
    await dbModule.db.insert(schema.tripMember).values([
      { tripId: tripA, userId: MEMBER },
      { tripId: tripA, userId: LEAVER },
    ]);
    expect(await trips.leaveTrip(tripA, LEAVER)).toBe("ok");
  });

  afterAll(async () => {
    if (!dbModule) return;
    await cleanUp();
    const { like, or } = orm;
    const { db } = dbModule;
    expect(await db.select().from(schema.cost).where(like(schema.cost.createdBy, `${ID_PREFIX}%`))).toEqual([]);
    expect(
      await db
        .select()
        .from(schema.booking)
        .where(or(like(schema.booking.createdBy, `${ID_PREFIX}%`), like(schema.booking.updatedBy, `${ID_PREFIX}%`))),
    ).toEqual([]);
    expect(await db.select().from(schema.user).where(like(schema.user.id, `${ID_PREFIX}%`))).toEqual([]);
    expect(await db.select().from(schema.trip).where(like(schema.trip.ownerId, `${ID_PREFIX}%`))).toEqual([]);
  });

  it("lets a member add a flight, read back in each airport's own time, with the trip's currency", async () => {
    const id = await bookings.createBooking(tripA, MEMBER, flight);
    expect(id).toEqual(expect.any(String));

    const view = await bookings.getBookingForMember(tripA, id!, OWNER);
    expect(view).toMatchObject({
      kind: "flight",
      airline: "Cebu Pacific",
      flightNumber: "5J 5741",
      from: { code: "MNL", label: "MNL", place: "Manila", zone: "Asia/Manila", day: DAY_1, time: "08:15" },
      to: { code: "SGN", label: "SGN", place: "Ho Chi Minh City", zone: "Asia/Ho_Chi_Minh", day: DAY_1, time: "09:55" },
      durationMinutes: 160,
      reference: "QX7RTA",
      pricePerPerson: 4800,
      priceCurrency: "PHP",
      updatedBy: "Ben",
    });
    expect(JSON.stringify(await bookings.listBookingsForMember(tripA, OWNER))).not.toContain("@example.test");
  });

  it("lets a member add, edit and delete a stay, and records who changed it", async () => {
    const id = (await bookings.createBooking(tripA, OWNER, stay))!;
    expect(await bookings.getBookingForMember(tripA, id, MEMBER)).toMatchObject({
      kind: "stay",
      name: "Lagoon View Cottages",
      link: "https://maps.app.goo.gl/abc",
      address: null,
      checkIn: { day: DAY_1, time: "14:00" },
      checkOut: { day: DAY_4, time: null },
      nights: 3,
      pricePerPerson: null,
      priceCurrency: null,
      updatedBy: "Maya",
    });

    const changed = input({ kind: "stay", name: "Bamboo House", startDay: DAY_2, endDay: DAY_3, pricePerPerson: "1,200" });
    await expect(bookings.updateBooking(tripA, id, MEMBER, changed)).resolves.toBe(true);
    expect(await bookings.getBookingForMember(tripA, id, OWNER)).toMatchObject({
      name: "Bamboo House",
      link: null,
      checkIn: { day: DAY_2, time: null },
      nights: 1,
      pricePerPerson: 1200,
      priceCurrency: "PHP",
      updatedBy: "Ben",
    });

    // A flight's input never rewrites a stay.
    await expect(bookings.updateBooking(tripA, id, OWNER, flight)).resolves.toBe(false);
    expect(await bookings.getBookingForMember(tripA, id, OWNER)).toMatchObject({ kind: "stay", name: "Bamboo House" });

    await expect(bookings.deleteBooking(tripA, id, MEMBER)).resolves.toBe(true);
    await expect(bookings.getBookingForMember(tripA, id, OWNER)).resolves.toBeNull();
    await expect(bookings.deleteBooking(tripA, id, MEMBER)).resolves.toBe(false);
  });

  it.each([
    ["a stranger", () => STRANGER],
    ["a person who left the trip", () => LEAVER],
    ["a member of another trip", () => OWNER_TWO],
  ])("gives %s nothing: no list, no booking, and nothing added, changed or deleted", async (_label, who) => {
    const outsider = who();
    const id = (await bookings.createBooking(tripA, OWNER, stay))!;
    const sneaky = input({ kind: "stay", name: "Sneaky", startDay: DAY_1, endDay: DAY_2 });

    await expect(bookings.listBookingsForMember(tripA, outsider)).resolves.toEqual([]);
    await expect(bookings.getBookingForMember(tripA, id, outsider)).resolves.toBeNull();
    await expect(bookings.createBooking(tripA, outsider, sneaky)).resolves.toBeNull();
    await expect(bookings.updateBooking(tripA, id, outsider, sneaky)).resolves.toBe(false);
    await expect(bookings.deleteBooking(tripA, id, outsider)).resolves.toBe(false);

    const after = await bookings.listBookingsForMember(tripA, OWNER);
    expect(after.some((view) => view.kind === "stay" && view.name === "Sneaky")).toBe(false);
    expect(await bookings.getBookingForMember(tripA, id, OWNER)).toMatchObject({ name: "Lagoon View Cottages", updatedBy: "Maya" });
  });

  it("keeps two groups apart: a booking id never works through the other trip", async () => {
    const inB = (await bookings.createBooking(tripB, OWNER_TWO, stay))!;
    await expect(bookings.getBookingForMember(tripA, inB, OWNER)).resolves.toBeNull();
    await expect(bookings.updateBooking(tripA, inB, OWNER, stay)).resolves.toBe(false);
    await expect(bookings.deleteBooking(tripA, inB, OWNER)).resolves.toBe(false);
    await expect(bookings.getBookingForMember(tripB, inB, OWNER_TWO)).resolves.not.toBeNull();
  });

  it("deletes a trip's bookings with the trip (P2)", async () => {
    const doomed = await trips.createTrip(OWNER, { ...tripInput, name: "Doomed trip" });
    await bookings.createBooking(doomed, OWNER, flight);
    await bookings.createBooking(doomed, OWNER, stay);
    const kept = (await bookings.createBooking(tripB, OWNER_TWO, stay))!;
    const rowsOf = (trip: string) =>
      dbModule.db.select().from(schema.booking).where(orm.eq(schema.booking.tripId, trip));
    expect(await rowsOf(doomed)).toHaveLength(2);

    await expect(trips.deleteTripForOwner(doomed, OWNER)).resolves.toBe(true);
    expect(await rowsOf(doomed)).toEqual([]);
    // Another group's bookings are untouched.
    await expect(bookings.getBookingForMember(tripB, kept, OWNER_TWO)).resolves.not.toBeNull();
  });

  describe("logged as a paid cost", () => {
    let payerSpot: string; // OWNER's spot in trip A

    beforeAll(async () => {
      payerSpot = (await trips.listTripMembers(tripA, OWNER)).find((person) => person.id === OWNER)!.spotId;
    });

    // MEMBER logs a cost that OWNER paid, from the given booking.
    async function logFrom(bookingId: string) {
      const id = `${ID_PREFIX}cost-${crypto.randomUUID()}`;
      const saved = await costs.createCost(
        tripA,
        MEMBER,
        id,
        {
          description: "Cottage stay",
          amount: 520000,
          paidBy: payerSpot,
          category: "lodging",
          spentOn: DAY_1,
          shares: [{ spotId: payerSpot, amount: 520000, originalAmount: null }],
          money: { kind: "trip" },
        },
        "keep",
        bookingId,
      );
      expect(saved).toBe("ok");
      return id;
    }

    const costRow = async (id: string) =>
      (await dbModule.db.select().from(schema.cost).where(orm.eq(schema.cost.id, id)))[0];
    const loggedInList = async (bookingId: string, viewer: string) =>
      (await bookings.listBookingsForMember(tripA, viewer)).find((view) => view.id === bookingId)?.logged;

    it("shows members the cost it was logged as, un-logs it in the trash and logs it again on restore", async () => {
      const bookingId = (await bookings.createBooking(tripA, OWNER, stay))!;
      const notLogged = (await bookings.createBooking(tripA, OWNER, flight))!;
      expect(await loggedInList(bookingId, OWNER)).toBeNull();

      const costId = await logFrom(bookingId);
      const logged = { costId, amount: 520000, currency: "PHP" };
      expect(await loggedInList(bookingId, OWNER)).toEqual({ ...logged, paidBy: { firstName: "Maya", isYou: true } });
      expect(await loggedInList(bookingId, MEMBER)).toEqual({ ...logged, paidBy: { firstName: "Maya", isYou: false } });
      expect((await bookings.getBookingForMember(tripA, bookingId, MEMBER))?.logged).toMatchObject(logged);
      expect(await loggedInList(notLogged, OWNER)).toBeNull();

      await expect(costs.deleteCost(tripA, costId, OWNER)).resolves.toBe(true);
      expect(await loggedInList(bookingId, OWNER)).toBeNull();
      await expect(costs.restoreCost(tripA, costId, OWNER)).resolves.toBe(true);
      expect(await loggedInList(bookingId, OWNER)).toMatchObject(logged);

      await expect(bookings.listBookingsForMember(tripA, STRANGER)).resolves.toEqual([]);
      await expect(bookings.getBookingForMember(tripA, bookingId, STRANGER)).resolves.toBeNull();
    });

    it("moves the cost to the trash when a member deletes the booking, and it can come back", async () => {
      const bookingId = (await bookings.createBooking(tripA, OWNER, stay))!;
      const costId = await logFrom(bookingId);
      expect((await costRow(costId)).bookingId).toBe(bookingId);

      // A stranger deletes nothing, so the cost stays live.
      await expect(bookings.deleteBooking(tripA, bookingId, OWNER_TWO)).resolves.toBe(false);
      expect((await costRow(costId)).deletedAt).toBeNull();

      await expect(bookings.deleteBooking(tripA, bookingId, OWNER)).resolves.toBe(true);
      expect(await costRow(costId)).toMatchObject({
        amount: 520000,
        deletedAt: expect.any(Date),
        deletedBy: OWNER,
        bookingId: null,
      });
      await expect(costs.restoreCost(tripA, costId, OWNER)).resolves.toBe(true);
      expect(await costRow(costId)).toMatchObject({ amount: 520000, deletedAt: null });
    });

    it("saves the cost with no link when the booking belongs to another trip", async () => {
      const inB = (await bookings.createBooking(tripB, OWNER_TWO, stay))!;
      const costId = await logFrom(inB);
      expect(await costRow(costId)).toMatchObject({ tripId: tripA, bookingId: null });
      expect((await bookings.getBookingForMember(tripB, inB, OWNER_TWO))?.logged).toBeNull();
    });
  });
});
