import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { dayFromToday } from "@/test/days";
import { validateBookingInput, type BookingInput } from "./booking-input";

// What can still change on a trip that is over, against the real dev database, with made-up
// people and trips that are deleted afterwards. Run with: npm.cmd run test:dev-db
//
// Safety rules (the same as trips.dev-db.test.ts):
// - The address comes from .env.development.local and nowhere else. No fallback: if that
//   file can't be used, the run stops before connecting to anything.
// - Nothing prints the address.
// - Every row this test adds has an id starting with ID_PREFIX, and cleanup removes only
//   those rows, including any left by an earlier run that crashed.

vi.mock("server-only", () => ({}));

const ID_PREFIX = "qa-dev-finished-lock-";
const RUN = crypto.randomUUID();
const OWNER = `${ID_PREFIX}owner-${RUN}`;
const MEMBER = `${ID_PREFIX}member-${RUN}`;
const STRANGER = `${ID_PREFIX}stranger-${RUN}`;
const LATECOMER = `${ID_PREFIX}latecomer-${RUN}`;

// Running while a test sets things up; `endTrip` then moves the last day into the past.
const tripInput = {
  name: "Saigon trip",
  startDate: dayFromToday(-10),
  endDate: dayFromToday(5),
  timeZone: "Asia/Manila",
  currency: "PHP",
  destination: null,
};
const PAST_END = dayFromToday(-3);

const ideaInput = {
  name: "Chợ Bến Thành",
  type: "sightseeing",
  duration: "half",
  link: null,
  area: null,
  costPerPerson: 120,
  notes: null,
};
const changedIdea = { ...ideaInput, name: "Changed" };
const when = { day: dayFromToday(-5), slot: "morning", time: null };
const newItem = { kind: "new" as const, name: "Airport transfer", notes: null, ...when };

function bookingInput(name: string): BookingInput {
  const result = validateBookingInput(
    { kind: "stay", name, startDay: dayFromToday(-8), endDay: dayFromToday(-6) },
    tripInput,
  );
  if (!result.ok) throw new Error(`test input refused: ${JSON.stringify(result.errors)}`);
  return result.value;
}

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

describe("a trip that is over, on the dev database", () => {
  let dbModule: typeof import("./db");
  let trips: typeof import("./trips");
  let ideas: typeof import("./ideas");
  let schedule: typeof import("./schedule");
  let bookings: typeof import("./bookings");
  let costs: typeof import("./costs");
  let payments: typeof import("./payments");
  let schema: typeof import("@/db/trip-schema") & typeof import("@/db/auth-schema");
  let orm: typeof import("drizzle-orm");

  async function cleanUp() {
    const { db } = dbModule;
    const { like } = orm;
    // Payments and costs first: they point at member rows with no cascade. A trip takes the rest
    // with it.
    await db.delete(schema.payment).where(like(schema.payment.createdBy, `${ID_PREFIX}%`));
    await db.delete(schema.cost).where(like(schema.cost.createdBy, `${ID_PREFIX}%`));
    await db.delete(schema.trip).where(like(schema.trip.ownerId, `${ID_PREFIX}%`));
    await db.delete(schema.user).where(like(schema.user.id, `${ID_PREFIX}%`));
  }

  beforeAll(async () => {
    vi.stubEnv("DATABASE_URL", devDatabaseAddress());
    vi.stubEnv("PREVIEW_DATABASE_URL", "");
    dbModule = await import("./db");
    trips = await import("./trips");
    ideas = await import("./ideas");
    schedule = await import("./schedule");
    bookings = await import("./bookings");
    costs = await import("./costs");
    payments = await import("./payments");
    schema = {
      ...(await import("@/db/trip-schema")),
      ...(await import("@/db/auth-schema")),
    };
    orm = await import("drizzle-orm");

    await cleanUp();
    await dbModule.db.insert(schema.user).values(
      [OWNER, MEMBER, STRANGER, LATECOMER].map((id, index) => ({
        id,
        name: ["Maya Test", "Ben Test", "Cho Test", "Lia Test"][index],
        email: `${id}@example.test`,
      })),
    );
  });

  afterAll(async () => {
    if (!dbModule) return;
    await cleanUp();
    const { like } = orm;
    const { db } = dbModule;
    expect(await db.select().from(schema.payment).where(like(schema.payment.createdBy, `${ID_PREFIX}%`))).toEqual([]);
    expect(await db.select().from(schema.cost).where(like(schema.cost.createdBy, `${ID_PREFIX}%`))).toEqual([]);
    expect(await db.select().from(schema.trip).where(like(schema.trip.ownerId, `${ID_PREFIX}%`))).toEqual([]);
    expect(await db.select().from(schema.user).where(like(schema.user.id, `${ID_PREFIX}%`))).toEqual([]);
  });

  async function runningTrip(): Promise<string> {
    const id = await trips.createTrip(OWNER, tripInput);
    await dbModule.db.insert(schema.tripMember).values({ tripId: id, userId: MEMBER });
    return id;
  }

  async function endTrip(tripId: string, endDate = PAST_END) {
    await dbModule.db.update(schema.trip).set({ endDate }).where(orm.eq(schema.trip.id, tripId));
  }

  async function tripRow(tripId: string) {
    const [row] = await dbModule.db.select().from(schema.trip).where(orm.eq(schema.trip.id, tripId));
    return row;
  }

  function costInput(spotId: string) {
    return {
      description: "Cottage stay",
      amount: 520000,
      paidBy: spotId,
      category: null,
      spentOn: dayFromToday(-8),
      shares: [{ spotId, amount: 520000, originalAmount: null }],
      money: { kind: "trip" as const },
    };
  }

  async function addCost(tripId: string, bookingId: string | null = null) {
    const spotId = (await trips.listTripMembers(tripId, OWNER)).find((person) => person.id === OWNER)!.spotId;
    const id = `${ID_PREFIX}cost-${crypto.randomUUID()}`;
    expect(await costs.createCost(tripId, OWNER, id, costInput(spotId), "keep", bookingId)).toBe("ok");
    return id;
  }

  // Every row a plan change could touch, logged costs included.
  async function planRows(tripId: string) {
    const { db } = dbModule;
    const { asc, eq, getTableColumns } = orm;
    const { idea, ideaVote, scheduleItem, booking, cost } = schema;
    const [ideaRows, voteRows, itemRows, bookingRows, costRows] = await db.batch([
      db.select().from(idea).where(eq(idea.tripId, tripId)).orderBy(asc(idea.id)),
      db
        .select(getTableColumns(ideaVote))
        .from(ideaVote)
        .innerJoin(idea, eq(idea.id, ideaVote.ideaId))
        .where(eq(idea.tripId, tripId))
        .orderBy(asc(ideaVote.ideaId), asc(ideaVote.userId)),
      db.select().from(scheduleItem).where(eq(scheduleItem.tripId, tripId)).orderBy(asc(scheduleItem.id)),
      db.select().from(booking).where(eq(booking.tripId, tripId)).orderBy(asc(booking.id)),
      db.select().from(cost).where(eq(cost.tripId, tripId)).orderBy(asc(cost.id)),
    ]);
    return { ideaRows, voteRows, itemRows, bookingRows, costRows };
  }

  type Attempt = (who: string) => Promise<unknown>;

  // `prepare` sets a running trip up so the change would be allowed, for the owner and for the
  // member. Then the trip ends, and the change must do nothing for either of them.
  async function expectRefused(prepare: (tripId: string) => Promise<Attempt>, refusal: null | false) {
    const tripId = await runningTrip();
    const attempt = await prepare(tripId);
    await endTrip(tripId);
    const before = await planRows(tripId);

    expect({ owner: await attempt(OWNER), member: await attempt(MEMBER) }).toEqual({
      owner: refusal,
      member: refusal,
    });
    expect(await planRows(tripId)).toEqual(before);
  }

  const addIdea = async (tripId: string) => (await ideas.createIdea(tripId, MEMBER, ideaInput))!;
  const addApprovedIdea = async (tripId: string) => {
    const id = await addIdea(tripId);
    expect(await ideas.approveIdea(tripId, id, OWNER)).toBe(true);
    return id;
  };
  const addItem = async (tripId: string) => (await schedule.addNewItem(tripId, MEMBER, newItem))!;
  const addBooking = async (tripId: string) =>
    (await bookings.createBooking(tripId, MEMBER, bookingInput("Maison Lê")))!;

  describe("ideas", () => {
    it("refuses adding an idea", () =>
      expectRefused(async (tripId) => (who) => ideas.createIdea(tripId, who, ideaInput), null));

    it("refuses editing an idea", () =>
      expectRefused(async (tripId) => {
        const id = await addIdea(tripId);
        return (who) => ideas.updateIdea(tripId, id, who, changedIdea);
      }, false));

    it("refuses deleting an idea", () =>
      expectRefused(async (tripId) => {
        const id = await addIdea(tripId);
        return (who) => ideas.deleteIdea(tripId, id, who);
      }, false));

    it("refuses a first vote", () =>
      expectRefused(async (tripId) => {
        const id = await addIdea(tripId);
        return (who) => ideas.setVote(tripId, id, who, 1);
      }, null));

    it.each([
      ["switching a vote", -1],
      ["taking a vote back", 1],
    ] as const)("refuses %s", (_label, choice) =>
      expectRefused(async (tripId) => {
        const id = await addIdea(tripId);
        for (const who of [OWNER, MEMBER]) await ideas.setVote(tripId, id, who, 1);
        return (who) => ideas.setVote(tripId, id, who, choice);
      }, null));

    it("refuses approving an idea", () =>
      expectRefused(async (tripId) => {
        const id = await addIdea(tripId);
        return (who) => ideas.approveIdea(tripId, id, who);
      }, false));

    it("refuses moving an approved idea back", () =>
      expectRefused(async (tripId) => {
        const id = await addApprovedIdea(tripId);
        return (who) => ideas.unapproveIdea(tripId, id, who);
      }, false));
  });

  describe("schedule", () => {
    it("refuses scheduling an approved idea", () =>
      expectRefused(async (tripId) => {
        const ideaId = await addApprovedIdea(tripId);
        return (who) => schedule.addIdeaToSchedule(tripId, who, { kind: "idea", ideaId, ...when });
      }, null));

    it("refuses adding a new item", () =>
      expectRefused(async (tripId) => (who) => schedule.addNewItem(tripId, who, newItem), null));

    it("refuses moving an item on its form", () =>
      expectRefused(async (tripId) => {
        const id = await addItem(tripId);
        return (who) => schedule.moveScheduleItem(tripId, id, who, { ...newItem, name: "Changed" });
      }, false));

    it("refuses dragging an item to another day", () =>
      expectRefused(async (tripId) => {
        const id = await addItem(tripId);
        return (who) => schedule.setScheduleItemDay(tripId, id, who, dayFromToday(-6));
      }, false));

    it("refuses removing an item", () =>
      expectRefused(async (tripId) => {
        const id = await addItem(tripId);
        return (who) => schedule.removeScheduleItem(tripId, id, who);
      }, false));
  });

  describe("bookings", () => {
    it("refuses adding a booking", () =>
      expectRefused(async (tripId) => (who) => bookings.createBooking(tripId, who, bookingInput("Sneaky")), null));

    it("refuses editing a booking", () =>
      expectRefused(async (tripId) => {
        const id = await addBooking(tripId);
        return (who) => bookings.updateBooking(tripId, id, who, bookingInput("Changed"));
      }, false));

    it("refuses deleting a booking, and leaves the cost logged from it out of the trash", () =>
      expectRefused(async (tripId) => {
        const id = await addBooking(tripId);
        await addCost(tripId, id);
        return (who) => bookings.deleteBooking(tripId, id, who);
      }, false));
  });

  describe("trip details", () => {
    it("refuses new details that would also reopen the trip, for the owner and a member", async () => {
      const tripId = await runningTrip();
      await endTrip(tripId);
      const before = await tripRow(tripId);
      const reopened = { ...tripInput, name: "Changed", endDate: dayFromToday(30), timeZone: "Pacific/Honolulu" };

      await expect(trips.updateTripForMember(tripId, OWNER, reopened)).resolves.toBe("over");
      await expect(trips.updateTripForMember(tripId, MEMBER, reopened)).resolves.toBe("over");
      await expect(trips.updateTripForMember(tripId, STRANGER, reopened)).resolves.toBe("not-found");
      expect(await tripRow(tripId)).toEqual(before);
    });

    it("says over, not currency-locked, when the trip also has costs, and never to a stranger", async () => {
      const tripId = await runningTrip();
      await addCost(tripId);
      await endTrip(tripId);
      const before = await tripRow(tripId);
      const inDollars = { ...tripInput, currency: "USD" };

      await expect(trips.updateTripForMember(tripId, MEMBER, inDollars)).resolves.toBe("over");
      await expect(trips.updateTripForMember(tripId, STRANGER, inDollars)).resolves.toBe("not-found");
      expect(await tripRow(tripId)).toEqual(before);
    });
  });

  it("still lets people settle costs and payments, and come, go and be managed", async () => {
    const tripId = await runningTrip();
    const bookingId = await addBooking(tripId);
    await endTrip(tripId);
    expect(await ideas.createIdea(tripId, OWNER, ideaInput)).toBeNull(); // the plan really is locked

    const people = async (who = OWNER) =>
      Object.fromEntries((await trips.listTripMembers(tripId, who)).map((person) => [person.name, person.spotId]));
    const costRow = async (id: string) =>
      (await dbModule.db.select().from(schema.cost).where(orm.eq(schema.cost.id, id)))[0];
    const spots = await people();
    const [ownerSpot, memberSpot] = [spots["Maya Test"], spots["Ben Test"]];

    // Costs, one of them logged from the booking.
    expect(await costRow(await addCost(tripId, bookingId))).toMatchObject({ bookingId, deletedAt: null });
    const costId = await addCost(tripId);
    const opened = (await costs.getCostForMember(tripId, costId, MEMBER))!;
    const changed = { ...costInput(ownerSpot), description: "Changed" };
    expect(await costs.updateCost(tripId, costId, MEMBER, changed, opened.updatedAt)).toMatchObject({ ok: true });
    expect(await costs.setCostPhotoForMember(tripId, costId, MEMBER, "cost-photos/made-up.jpg")).toMatchObject({ ok: true });
    expect(await costs.deleteCost(tripId, costId, MEMBER)).toBe(true);
    expect((await costRow(costId)).deletedAt).not.toBeNull();
    expect(await costs.restoreCost(tripId, costId, MEMBER)).toBe(true);
    expect(await costRow(costId)).toMatchObject({
      description: "Changed",
      photoPath: "cost-photos/made-up.jpg",
      deletedAt: null,
    });
    // Off again: no such file exists, and deleting the trip below would ask the photo store for it.
    await costs.setCostPhotoForMember(tripId, costId, MEMBER, null);

    // Payments.
    const paymentId = `${ID_PREFIX}payment-${RUN}`;
    const paymentIds = async () =>
      (await dbModule.db.select().from(schema.payment).where(orm.eq(schema.payment.tripId, tripId))).map((row) => row.id);
    expect(
      await payments.recordPayment({
        tripId,
        paymentId,
        fromSpot: memberSpot,
        toSpot: ownerSpot,
        amount: 5000,
        method: "gcash",
        receiptPath: null,
        userId: MEMBER,
      }),
    ).toBe("ok");
    expect(await paymentIds()).toEqual([paymentId]);
    expect(await payments.deletePayment(tripId, paymentId, MEMBER)).toEqual({ receiptPath: null });
    expect(await paymentIds()).toEqual([]);

    // Guests: one renamed and removed, one whose spot is taken over by link.
    expect(await trips.addGuest(tripId, MEMBER, "Dana")).toBe("ok");
    const dana = (await people()).Dana;
    expect(await trips.renameGuest(tripId, dana, MEMBER, "Dani")).toBe("ok");
    expect((await people()).Dani).toBe(dana);
    expect(await trips.removeGuest(tripId, dana, MEMBER)).toBe("ok");
    expect(await trips.addGuest(tripId, MEMBER, "Eli")).toBe("ok");
    const eli = (await people()).Eli;

    const code = (await trips.getInviteCodeForMember(tripId, MEMBER))!;
    expect(await trips.joinTripByInviteCode(code, LATECOMER, eli)).toEqual({ tripId, joined: true });
    expect(await trips.joinTripByInviteCode(code, STRANGER)).toEqual({ tripId, joined: true });
    const joined = await people();
    expect(joined).toEqual({
      "Maya Test": ownerSpot,
      "Ben Test": memberSpot,
      "Lia Test": eli,
      "Cho Test": expect.any(String),
    });

    // Managing people: a new link, a removal, a new owner, someone leaving, and the trip itself.
    expect(await trips.resetInviteCode(tripId, OWNER)).toBe(true);
    expect(await trips.getTripByInviteCode(code)).toBeNull();
    expect(await trips.removeMember(tripId, joined["Cho Test"], OWNER)).toBe(true);
    expect(await trips.transferOwnership(tripId, memberSpot, OWNER)).toBe(true);
    expect((await tripRow(tripId)).ownerId).toBe(MEMBER);
    expect(await trips.leaveTrip(tripId, OWNER)).toBe("ok");
    expect(await people(MEMBER)).toEqual({ "Ben Test": memberSpot, "Lia Test": eli });
    expect(await trips.deleteTripForOwner(tripId, MEMBER)).toBe(true);
    expect(await tripRow(tripId)).toBeUndefined();
  }, 60_000);

  // The moment is passed in, so these days are fixed. Noon in Manila on June 10.
  describe("moving the last day", () => {
    const NOW = new Date("2027-06-10T04:00:00Z");
    const LAST_DAY = "2027-06-05";
    const TODAY = "2027-06-10";

    it("is refused for anyone but the owner, and for a day that isn't later", async () => {
      const tripId = await runningTrip();
      await endTrip(tripId, LAST_DAY);
      const before = await tripRow(tripId);

      for (const who of [MEMBER, STRANGER]) {
        await expect(trips.extendFinishedTrip(tripId, who, "2027-06-20", NOW)).resolves.toBe(false);
      }
      for (const day of ["2027-06-04", LAST_DAY]) {
        await expect(trips.extendFinishedTrip(tripId, OWNER, day, NOW)).resolves.toBe(false);
      }
      expect(await tripRow(tripId)).toEqual(before);
    });

    it("is refused while the trip is still running, on its last day too", async () => {
      const tripId = await runningTrip();
      await endTrip(tripId, TODAY);

      await expect(trips.extendFinishedTrip(tripId, OWNER, "2027-06-20", NOW)).resolves.toBe(false);
      expect((await tripRow(tripId)).endDate).toBe(TODAY);
    });

    it("changes only the last day, and opens the plan once that day is today", async () => {
      const tripId = await runningTrip();
      await endTrip(tripId, LAST_DAY);
      const before = await tripRow(tripId);

      // Later, but still in the past: saved, and the plan stays closed.
      await expect(trips.extendFinishedTrip(tripId, OWNER, "2027-06-09", NOW)).resolves.toBe(true);
      await expect(ideas.createIdea(tripId, MEMBER, ideaInput, NOW)).resolves.toBeNull();

      await expect(trips.extendFinishedTrip(tripId, OWNER, TODAY, NOW)).resolves.toBe(true);
      expect(await tripRow(tripId)).toEqual({ ...before, endDate: TODAY, updatedAt: expect.any(Date) });
      await expect(ideas.createIdea(tripId, MEMBER, ideaInput, NOW)).resolves.toEqual(expect.any(String));
    });
  });
});
