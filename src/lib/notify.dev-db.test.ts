import { createDecipheriv, createECDH, hkdfSync, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// Who a notification reaches, how often, and what happens when a push service fails, against the
// real dev database, with made-up people and trips that are deleted afterwards.
// Run with: npm.cmd run test:dev-db
//
// Safety rules (the same as payments.dev-db.test.ts):
// - The address comes from .env.development.local and nowhere else. No fallback: if that
//   file can't be used, the run stops before connecting to anything.
// - Nothing prints the address.
// - Every row this test adds belongs to an id starting with ID_PREFIX, and cleanup removes only
//   those rows, including any left by an earlier run that crashed.
// - Nothing is sent: every call gets a stand-in for fetch, and the phones' addresses are made up.

vi.mock("server-only", () => ({}));
vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 }); // many round trips to Neon

const ID_PREFIX = "qa-dev-notify-";
const RUN = crypto.randomUUID();
const KINDS = ["costs", "payments", "bookings", "schedule", "ideas", "approvals", "people"] as const;
type Kind = (typeof KINDS)[number];

// Everyone is in the trip "saigon" unless it says otherwise.
const people = {
  ben: "Ben Test", // does everything here
  ana: "Ana Test",
  hal: "Hal Test", // has every kind on, in both trips
  carla: "Carla Test", // never touched a switch
  ida: "Ida Test", // never touched a switch, and has no part in any cost
  fay: "Fay Test",
  eli: "Eli Test", // muted the trip, every kind on
  dan: "Dan Test", // left the trip, every kind on
  stranger: "Sam Test", // owns the other trip, every kind on
};
type Person = keyof typeof people;
const idOf = (person: Person) => `${ID_PREFIX}${person}-${RUN}`;
const rowId = (name: string) => `${ID_PREFIX}${name}-${RUN}`;

// Real keys, because a message really is encrypted for the phone.
function newKeys() {
  const pair = createECDH("prime256v1");
  const publicKey = pair.generateKeys();
  return { pair, publicKey };
}
const phoneKeys = newKeys();
const phoneSecret = randomBytes(16);

function ownKeyPair() {
  const { pair, publicKey } = newKeys();
  const privateKey = Buffer.alloc(32); // the key comes without its leading zeros
  const short = pair.getPrivateKey();
  short.copy(privateKey, 32 - short.length);
  return { publicKey: publicKey.toString("base64url"), privateKey: privateKey.toString("base64url") };
}

// Opens a message the way the phone does (RFC 8291 and RFC 8188, one record).
function openMessage(body: Uint8Array): unknown {
  const message = Buffer.from(body);
  const salt = message.subarray(0, 16);
  const senderKey = message.subarray(21, 21 + message[20]!);
  const sealed = message.subarray(21 + message[20]!);
  const derive = (secret: Uint8Array, from: Uint8Array, info: Uint8Array | string, length: number) =>
    Buffer.from(hkdfSync("sha256", secret, from, info, length));
  const shared = phoneKeys.pair.computeSecret(senderKey);
  const info = Buffer.concat([Buffer.from("WebPush: info\0"), phoneKeys.publicKey, senderKey]);
  const secret = derive(shared, phoneSecret, info, 32);
  const key = derive(secret, salt, "Content-Encoding: aes128gcm\0", 16);
  const nonce = derive(secret, salt, "Content-Encoding: nonce\0", 12);
  const opener = createDecipheriv("aes-128-gcm", key, nonce).setAuthTag(sealed.subarray(-16));
  const padded = Buffer.concat([opener.update(sealed.subarray(0, -16)), opener.final()]);
  return JSON.parse(padded.subarray(0, padded.lastIndexOf(2)).toString("utf8")); // a 2 ends the text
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

describe("notifications on the dev database", () => {
  let dbModule: typeof import("./db");
  let schema: typeof import("@/db/trip-schema") & typeof import("@/db/auth-schema");
  let orm: typeof import("drizzle-orm");
  let saigon: string;
  let cebu: string; // the stranger's trip, with hal
  const spot: Record<string, string> = {};

  async function cleanUp() {
    const { db } = dbModule;
    const { like } = orm;
    const mine = `${ID_PREFIX}%`;
    // These don't go away with the person.
    if (schema.feedback) await db.delete(schema.feedback).where(like(schema.feedback.userId, mine));
    if (schema.pushPhone) await db.delete(schema.pushPhone).where(like(schema.pushPhone.userId, mine));
    if (schema.notifySetting) await db.delete(schema.notifySetting).where(like(schema.notifySetting.userId, mine));
    // Costs and payments point at spots without cascade, so they go first.
    await db.delete(schema.payment).where(like(schema.payment.createdBy, mine));
    await db.delete(schema.cost).where(like(schema.cost.createdBy, mine));
    await db.delete(schema.trip).where(like(schema.trip.ownerId, mine)); // its other rows go with it
    await db.delete(schema.user).where(like(schema.user.id, mine));
  }

  beforeAll(async () => {
    vi.stubEnv("DATABASE_URL", devDatabaseAddress());
    vi.stubEnv("PREVIEW_DATABASE_URL", "");
    const vapid = ownKeyPair(); // made up for this run
    vi.stubEnv("VAPID_PUBLIC_KEY", vapid.publicKey);
    vi.stubEnv("VAPID_PRIVATE_KEY", vapid.privateKey);
    vi.stubEnv("VAPID_SUBJECT", "mailto:test@example.test");
    dbModule = await import("./db");
    const trips = await import("./trips");
    schema = {
      ...(await import("@/db/trip-schema")),
      ...(await import("@/db/auth-schema")),
    };
    orm = await import("drizzle-orm");
    const { db } = dbModule;

    await cleanUp(); // anything left by an earlier crashed run
    await db.insert(schema.user).values(
      (Object.keys(people) as Person[]).map((person) => ({
        id: idOf(person),
        name: people[person],
        email: `${idOf(person)}@example.test`,
      })),
    );
    const input = {
      name: "Saigon barkada",
      startDate: "2027-05-08",
      endDate: "2027-05-12",
      timeZone: "Asia/Ho_Chi_Minh",
      currency: "PHP",
      destination: null,
    };
    saigon = await trips.createTrip(idOf("ben"), input);
    cebu = await trips.createTrip(idOf("stranger"), { ...input, name: "Cebu weekend" });
    const others: Person[] = ["ana", "hal", "carla", "ida", "fay", "eli", "dan"];
    await db.insert(schema.tripMember).values([
      ...others.map((person) => ({
        tripId: saigon,
        userId: idOf(person),
        leftAt: person === "dan" ? new Date() : null,
      })),
      { tripId: cebu, userId: idOf("hal") },
    ]);
    await db.insert(schema.tripMember).values({ tripId: saigon, guestName: "Gus", addedBy: idOf("ben") });
    for (const row of await db.select().from(schema.tripMember).where(orm.inArray(schema.tripMember.tripId, [saigon, cebu]))) {
      const name = row.guestName ?? (Object.keys(people) as Person[]).find((person) => idOf(person) === row.userId)!;
      spot[row.tripId === saigon ? name : `${name} in cebu`] = row.id;
    }

    // A cost HAL paid and has no share in, one in the trash, and one in the other trip.
    const costRow = (name: string, tripId: string, paidBy: string, createdBy: Person) => ({
      id: rowId(name),
      tripId,
      description: "Dinner at Quán Bụi",
      amount: 1234567,
      currency: "PHP",
      paidBy,
      spentOn: "2027-05-09",
      createdBy: idOf(createdBy),
      updatedBy: idOf(createdBy),
    });
    await db.insert(schema.cost).values([
      costRow("cost", saigon, spot.hal!, "ben"),
      { ...costRow("trashed", saigon, spot.hal!, "ben"), deletedAt: new Date(), deletedBy: idOf("ben") },
      costRow("cebu-cost", cebu, spot["hal in cebu"]!, "stranger"),
    ]);
    await db.insert(schema.costShare).values(
      ["ben", "ana", "carla", "fay", "eli", "dan", "Gus"].map((name) => ({
        costId: rowId("cost"),
        spotId: spot[name]!,
        amount: 176367,
      })),
    );

    const stay = { kind: "stay", name: "Maison Lê", startDay: "2027-05-08", endDay: "2027-05-10" };
    await db.insert(schema.booking).values([
      {
        ...stay,
        id: rowId("stay"),
        tripId: saigon,
        pricePerPerson: 7654,
        priceCurrency: "PHP",
        createdBy: idOf("ben"),
        updatedBy: idOf("ben"),
      },
      { ...stay, id: rowId("cebu-stay"), tripId: cebu, createdBy: idOf("stranger"), updatedBy: idOf("stranger") },
    ]);

    const ideaRow = (name: string, tripId: string, createdBy: Person, approved: boolean) => ({
      id: rowId(name),
      tripId,
      name: "Củ Chi tunnels",
      type: "sightseeing",
      duration: "half",
      createdBy: idOf(createdBy),
      ...(approved ? { approvedAt: new Date(), approvedBy: idOf(createdBy) } : {}),
    });
    await db.insert(schema.idea).values([
      ideaRow("idea", saigon, "ben", false),
      ideaRow("approved", saigon, "ben", true),
      ideaRow("cebu-idea", cebu, "stranger", false),
      ideaRow("cebu-approved", cebu, "stranger", true),
    ]);
  });

  afterAll(async () => {
    if (!dbModule) return;
    await cleanUp();
    expect(await dbModule.db.select().from(schema.user).where(orm.like(schema.user.id, `${ID_PREFIX}%`))).toEqual([]);
  });

  const switches = (on: readonly Kind[]) =>
    Object.fromEntries(KINDS.map((kind) => [kind, on.includes(kind)])) as Record<Kind, boolean>;

  async function setSwitches(person: Person, on: readonly Kind[]) {
    const { db } = dbModule;
    await db
      .insert(schema.notifySetting)
      .values({ userId: idOf(person), ...switches(on) })
      .onConflictDoUpdate({ target: schema.notifySetting.userId, set: switches(on) });
  }

  // Every test starts with one phone for each person, the switches above, and nothing sent yet.
  beforeEach(async () => {
    expect(schema.pushPhone, "trip-schema.ts has the phones").toBeDefined();
    expect(schema.notifySetting, "trip-schema.ts has the switches").toBeDefined();
    expect(schema.notifyThrottle, "trip-schema.ts has the 30-minute limit").toBeDefined();
    const { db } = dbModule;
    const { inArray, like } = orm;
    await db.batch([
      db.delete(schema.notifyThrottle).where(inArray(schema.notifyThrottle.tripId, [saigon, cebu])),
      db.delete(schema.pushPhone).where(like(schema.pushPhone.userId, `${ID_PREFIX}%`)),
      db.delete(schema.notifySetting).where(like(schema.notifySetting.userId, `${ID_PREFIX}%`)),
      db.insert(schema.pushPhone).values(
        (Object.keys(people) as Person[]).map((person) => ({
          userId: idOf(person),
          address: addressOf(person),
          p256dh: phoneKeys.publicKey.toString("base64url"),
          auth: phoneSecret.toString("base64url"),
        })),
      ),
      db.insert(schema.notifySetting).values(
        (["ben", "ana", "hal", "fay", "eli", "dan", "stranger"] as const).map((person) => ({
          userId: idOf(person),
          ...switches(KINDS),
        })),
      ),
      db.update(schema.tripMember).set({ muted: true }).where(orm.eq(schema.tripMember.id, spot.eli!)),
    ]);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  const addressOf = (person: Person) => `https://fcm.googleapis.com/fcm/send/${idOf(person)}`;
  const personAt = (input: unknown) =>
    (Object.keys(people) as Person[]).find((person) => addressOf(person) === String(input)) ?? String(input);

  type Event = { kind: Kind; tripId: string; actorId: string; [id: string]: string };
  type Post = (person: string, init: RequestInit) => Promise<Response>;

  async function send(event: Event, { now, post }: { now?: Date; post: typeof fetch }) {
    let sender;
    try {
      sender = await import("./notify");
    } catch (error) {
      return expect.fail(`src/lib/notify.ts can't be used: ${error}`);
    }
    await sender.sendNotifications(event as never, { now, post });
  }

  // Who a change reaches, in alphabetical order, one entry for each message.
  async function reached(event: Event, now?: Date) {
    const got: string[] = [];
    const post = (async (input: unknown) => {
      got.push(personAt(input));
      return new Response(null, { status: 201 });
    }) as typeof fetch;
    await send(event, { now, post });
    return got.sort();
  }

  const byBen = (kind: Kind, ids: Record<string, string> = {}): Event => ({
    kind,
    tripId: saigon,
    actorId: idOf("ben"),
    ...ids,
  });
  const changes: Record<Kind, () => Event> = {
    costs: () => byBen("costs", { costId: rowId("cost") }),
    payments: () => byBen("payments", { paymentId: rowId("payment") }),
    bookings: () => byBen("bookings", { bookingId: rowId("stay") }),
    schedule: () => byBen("schedule"),
    ideas: () => byBen("ideas", { ideaId: rowId("idea") }),
    approvals: () => byBen("approvals", { ideaId: rowId("approved") }),
    people: () => byBen("people"),
  };

  async function addPayment(name: string, from: string, to: string, tripId = saigon, createdBy: Person = "ben") {
    await dbModule.db.insert(schema.payment).values({
      id: rowId(name),
      tripId,
      fromSpot: spot[from]!,
      toSpot: spot[to]!,
      amount: 50000,
      currency: "PHP",
      method: "cash",
      createdBy: idOf(createdBy),
    });
    return rowId(name);
  }

  describe("who gets what", () => {
    it("tells the payer and the people with a share about a cost, by default too", async () => {
      // Ida has no part in it. Ben did it, Eli muted the trip, Dan left and Gus is a guest.
      await setSwitches("fay", KINDS.filter((kind) => kind !== "costs"));
      await setSwitches("ana", ["costs"]);
      expect(await reached(changes.costs())).toEqual(["ana", "carla", "hal"]);
    });

    it("tells only the other person about a payment, whichever way it went, by default too", async () => {
      await setSwitches("fay", KINDS.filter((kind) => kind !== "payments"));
      await setSwitches("ana", ["payments"]);
      const reach = async (name: string, from: string, to: string) =>
        reached(byBen("payments", { paymentId: await addPayment(name, from, to) }));
      expect(await reach("to-ana", "ben", "ana")).toEqual(["ana"]);
      expect(await reach("from-carla", "carla", "ben")).toEqual(["carla"]);
      expect(await reach("to-fay", "ben", "fay")).toEqual([]);
      expect(await reach("to-eli", "ben", "eli")).toEqual([]);
      expect(await reach("to-dan", "ben", "dan")).toEqual([]);
      expect(await reach("to-gus", "ben", "Gus")).toEqual([]);
    });

    // Carla and Ida never touched a switch, and these kinds start off.
    it.each(["bookings", "schedule", "ideas", "approvals", "people"] as const)(
      "tells everyone in the trip who switched %s on, and nobody else",
      async (kind) => {
        await setSwitches("ana", [kind]);
        await setSwitches("fay", KINDS.filter((other) => other !== kind));
        expect(await reached(changes[kind]())).toEqual(["ana", "hal"]);
      },
    );

    it("tells every phone of one person", async () => {
      await dbModule.db
        .update(schema.pushPhone)
        .set({ userId: idOf("ana") })
        .where(orm.eq(schema.pushPhone.address, addressOf("fay")));
      expect(await reached(changes.bookings())).toEqual(["ana", "fay", "hal"]);
    });
  });

  describe("an event that doesn't fit the trip", () => {
    it.each(KINDS)("sends nothing about %s from someone outside the trip", async (kind) => {
      if (kind === "payments") await addPayment("payment", "ben", "ana");
      const event = changes[kind]();
      expect(await reached({ ...event, actorId: idOf("stranger") })).toEqual([]);
      expect(await reached({ ...event, actorId: idOf("dan") })).toEqual([]); // he left
      expect(await reached(event)).toContain("ana");
      if (kind === "payments") await dbModule.db.delete(schema.payment).where(orm.eq(schema.payment.id, rowId("payment")));
    });

    it("sends nothing about something in another trip, or a cost in the trash", async () => {
      const cebuPayment = await addPayment("cebu-payment", "stranger in cebu", "hal in cebu", cebu, "stranger");
      for (const event of [
        byBen("costs", { costId: rowId("cebu-cost") }),
        byBen("costs", { costId: rowId("trashed") }),
        byBen("payments", { paymentId: cebuPayment }),
        byBen("bookings", { bookingId: rowId("cebu-stay") }),
        byBen("ideas", { ideaId: rowId("cebu-idea") }),
        byBen("approvals", { ideaId: rowId("cebu-approved") }),
      ]) {
        expect(await reached(event), `${event.kind} sends nothing`).toEqual([]);
      }
      // The same things do send in the trip they are in, where only Hal is besides their owner.
      const bySam = { tripId: cebu, actorId: idOf("stranger") };
      expect(await reached({ kind: "costs", ...bySam, costId: rowId("cebu-cost") })).toEqual(["hal"]);
      expect(await reached({ kind: "payments", ...bySam, paymentId: cebuPayment })).toEqual(["hal"]);
      expect(await reached({ kind: "bookings", ...bySam, bookingId: rowId("cebu-stay") })).toEqual(["hal"]);
      expect(await reached({ kind: "ideas", ...bySam, ideaId: rowId("cebu-idea") })).toEqual(["hal"]);
      expect(await reached({ kind: "approvals", ...bySam, ideaId: rowId("cebu-approved") })).toEqual(["hal"]);
    });
  });

  // The whole message is compared, so an amount or any other extra would show.
  it.each([
    ["cost", "costs", () => ["Ben added Dinner at Quán Bụi", `/trips/${saigon}/costs/${rowId("cost")}`]],
    ["booking", "bookings", () => ["Ben added a stay: Maison Lê", `/trips/${saigon}/bookings#booking-${rowId("stay")}`]],
  ] as const)("sends the approved words about a %s, and nothing else", async (_, kind, words) => {
    const messages: unknown[] = [];
    const post = (async (_input: unknown, init: RequestInit) => {
      messages.push(openMessage(init.body as Uint8Array));
      return new Response(null, { status: 201 });
    }) as typeof fetch;
    await send(changes[kind](), { post });
    const [line, url] = words();
    expect(messages.length).toBeGreaterThan(0);
    for (const message of messages) expect(message).toEqual({ title: "Saigon barkada", line, url });
  });

  // No trip is involved here, so who is in one, left it or muted it makes no difference.
  describe("feedback", () => {
    const MESSAGE = "The amount box jumps when I pick VND.";
    const REPLY = "Found it, thank you.";
    const sent = (actor: Person, name: string) =>
      ({ kind: "feedback", actorId: idOf(actor), feedbackId: rowId(name) }) as unknown as Event;
    const replied = (actor: Person, name: string) =>
      ({ kind: "replies", actorId: idOf(actor), feedbackId: rowId(name) }) as unknown as Event;
    const switchOff = (person: Person, kind: "replies" | "feedback") =>
      dbModule.db
        .update(schema.notifySetting)
        .set({ [kind]: false })
        .where(orm.eq(schema.notifySetting.userId, idOf(person)));

    beforeEach(async () => {
      expect(schema.feedback, "trip-schema.ts has the feedback table").toBeDefined();
      vi.stubEnv("OWNER_USER_ID", idOf("ana"));
      const { db } = dbModule;
      const row = (name: string, person: Person, kind: string, reply: string | null) => ({
        id: rowId(name),
        userId: idOf(person),
        kind,
        message: MESSAGE,
        reply,
      });
      await db.delete(schema.feedback).where(orm.like(schema.feedback.userId, `${ID_PREFIX}%`));
      await db.insert(schema.feedback).values([
        row("ben-bug", "ben", "bug", REPLY),
        row("ben-idea", "ben", "suggestion", null),
        row("carla-bug", "carla", "bug", REPLY),
        row("ana-bug", "ana", "bug", REPLY),
      ]);
    });

    it("tells only the owner about a new message, by default too", async () => {
      expect(await reached(sent("ben", "ben-bug"))).toEqual(["ana"]);
      expect(await reached(sent("ana", "ana-bug"))).toEqual([]); // the owner's own
      expect(await reached(sent("ben", "carla-bug"))).toEqual([]); // not his message
      await switchOff("ana", "feedback");
      expect(await reached(sent("ben", "ben-bug"))).toEqual([]);

      vi.stubEnv("OWNER_USER_ID", idOf("carla")); // never touched a switch
      expect(await reached(sent("ben", "ben-bug"))).toEqual(["carla"]);
      vi.stubEnv("OWNER_USER_ID", undefined);
      expect(await reached(sent("ben", "ben-bug"))).toEqual([]);
    });

    it("tells only the sender about the owner's reply, by default too", async () => {
      expect(await reached(replied("ana", "ben-bug"))).toEqual(["ben"]);
      expect(await reached(replied("ana", "carla-bug"))).toEqual(["carla"]); // never touched a switch
      expect(await reached(replied("ana", "ben-idea"))).toEqual([]); // there is no reply
      expect(await reached(replied("ana", "ana-bug"))).toEqual([]); // the owner's own
      expect(await reached(replied("hal", "ben-bug"))).toEqual([]); // not the owner
      await switchOff("ben", "replies");
      expect(await reached(replied("ana", "ben-bug"))).toEqual([]);

      vi.stubEnv("OWNER_USER_ID", undefined);
      expect(await reached(replied("ana", "carla-bug"))).toEqual([]);
    });

    // The whole message is compared, so a word of the feedback or the reply would show.
    it("sends the approved words and nothing else", async () => {
      const messages: unknown[] = [];
      const post = (async (_input: unknown, init: RequestInit) => {
        messages.push(openMessage(init.body as Uint8Array));
        return new Response(null, { status: 201 });
      }) as typeof fetch;
      await send(sent("ben", "ben-bug"), { post });
      await send(sent("ben", "ben-idea"), { post });
      await send(replied("ana", "ben-bug"), { post });
      expect(messages).toEqual([
        { title: "Sidequest", line: "New bug from Ben", url: `/feedback/inbox/${rowId("ben-bug")}` },
        { title: "Sidequest", line: "New suggestion from Ben", url: `/feedback/inbox/${rowId("ben-idea")}` },
        { title: "Sidequest", line: "You have a reply to your feedback", url: "/feedback" },
      ]);
    });
  });

  describe("the 30-minute limit", () => {
    const START = Date.parse("2027-05-01T09:00:00Z");
    const MINUTES_30 = 30 * 60_000;
    const at = (ms: number) => new Date(START + ms);

    it.each(["schedule", "ideas"] as const)("sends one round about %s, and the next after 30 minutes", async (kind) => {
      expect(await reached(changes[kind](), at(0))).toContain("ana");
      expect(await reached(changes[kind](), at(1000))).toEqual([]);
      expect(await reached(changes[kind](), at(MINUTES_30 - 1))).toEqual([]);
      expect(await reached(changes[kind](), at(MINUTES_30))).toContain("ana");
      expect(await reached(changes[kind](), at(MINUTES_30 + 1000))).toEqual([]);
    });

    it.each(["schedule", "ideas"] as const)("sends one round when two people change %s at the same moment", async (kind) => {
      const event = changes[kind]();
      const rounds = await Promise.all([
        reached(event, at(0)),
        reached({ ...event, actorId: idOf("hal") }, at(0)),
      ]);
      // Ana hears about changes by either of them.
      expect(rounds.flat().filter((person) => person === "ana")).toHaveLength(1);
    });

    it("counts each kind and each trip on its own", async () => {
      expect(await reached(changes.schedule(), at(0))).toContain("ana");
      expect(await reached(changes.ideas(), at(1000))).toContain("ana");
      expect(await reached({ kind: "schedule", tripId: cebu, actorId: idOf("stranger") }, at(2000))).toEqual(["hal"]);
    });

    it("isn't used up by a change nobody would hear about", async () => {
      const listeners: Person[] = ["ana", "hal", "fay"];
      for (const person of listeners) await setSwitches(person, []);
      expect(await reached(changes.schedule(), at(0))).toEqual([]);
      await setSwitches("ana", ["schedule"]);
      expect(await reached(changes.schedule(), at(1000))).toEqual(["ana"]);
    });
  });

  describe("a push service that fails", () => {
    const phonesLeft = async () =>
      (await dbModule.db.select().from(schema.pushPhone).where(orm.like(schema.pushPhone.userId, `${ID_PREFIX}%`)))
        .map((row) => personAt(row.address))
        .sort();
    const everyone = (Object.keys(people) as string[]).sort();

    // Gives each person's phone its own answer, and keeps who was asked.
    function service(answers: Record<string, Post>) {
      const asked: string[] = [];
      const post = (async (input: unknown, init: RequestInit) => {
        const person = personAt(input);
        asked.push(person);
        return answers[person] ? answers[person](person, init) : new Response(null, { status: 201 });
      }) as typeof fetch;
      return { asked, post };
    }
    const status = (code: number): Post => async () => new Response(null, { status: code });

    it("forgets a phone that is gone, keeps one that only failed, and still tells the others", async () => {
      vi.spyOn(console, "error").mockImplementation(() => {});
      const first = service({ ana: status(410), fay: status(404), hal: status(500) });
      await send(changes.bookings(), { post: first.post });
      expect(first.asked.sort()).toEqual(["ana", "fay", "hal"]);
      const kept = everyone.filter((person) => person !== "ana" && person !== "fay");
      expect(await phonesLeft()).toEqual(kept);

      const second = service({
        hal: async () => {
          throw new TypeError("fetch failed");
        },
        carla: status(429),
      });
      await send(changes.costs(), { post: second.post });
      expect(second.asked.sort()).toEqual(["carla", "hal"]);
      expect(await phonesLeft()).toEqual(kept);
    });

    it("gives up on a silent service after 5 seconds, without holding up the other phones", async () => {
      vi.spyOn(console, "error").mockImplementation(() => {});
      // Only the time limit's own clock is replaced; the database keeps its own.
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
      vi.spyOn(AbortSignal, "timeout").mockImplementation((ms) => {
        const limit = new AbortController();
        setTimeout(() => limit.abort(new DOMException("Timed out", "TimeoutError")), ms);
        return limit.signal;
      });
      const silent: Post = (_, init) =>
        new Promise((_resolve, reject) => init.signal?.addEventListener("abort", () => reject(init.signal!.reason)));
      const { asked, post } = service({ ana: silent });

      let ended = false;
      const sending = send(changes.bookings(), { post }).finally(() => {
        ended = true;
      });
      sending.catch(() => {}); // reported by the await below
      const giveUp = performance.now() + 20_000;
      while (asked.length < 3 && !ended && performance.now() < giveUp) await new Promise((resolve) => setImmediate(resolve));
      expect(asked.sort()).toEqual(["ana", "fay", "hal"]);

      await vi.advanceTimersByTimeAsync(4999);
      expect(ended).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      await sending;
      expect(await phonesLeft()).toEqual(everyone);
    });
  });
});
