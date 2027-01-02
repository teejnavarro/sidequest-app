import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// Who sees and answers feedback, and how much one person can send, against the real dev database,
// with made-up people who are deleted afterwards. Run with: npm.cmd run test:dev-db
//
// Safety rules (the same as payments.dev-db.test.ts):
// - The address comes from .env.development.local and nowhere else. No fallback: if that
//   file can't be used, the run stops before connecting to anything.
// - Nothing prints the address.
// - Every row this test adds belongs to an id starting with ID_PREFIX, and cleanup removes only
//   those rows, including any left by an earlier run that crashed.
// - The inbox holds everyone's feedback, so only this run's own rows are looked at.

vi.mock("server-only", () => ({}));
vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 }); // many round trips to Neon

const ID_PREFIX = "qa-dev-feedback-";
const RUN = crypto.randomUUID();
const OWNER = `${ID_PREFIX}owner-${RUN}`;
const BEN = `${ID_PREFIX}ben-${RUN}`;
const CARLA = `${ID_PREFIX}carla-${RUN}`;
const rowId = (name: string) => `${ID_PREFIX}${name}-${RUN}`;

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

describe("feedback on the dev database", () => {
  let dbModule: typeof import("./db");
  let schema: typeof import("@/db/trip-schema") & typeof import("@/db/auth-schema");
  let orm: typeof import("drizzle-orm");
  let feedback: typeof import("./feedback");

  async function clearFeedback() {
    // It doesn't go away with the person.
    if (schema.feedback) {
      await dbModule.db.delete(schema.feedback).where(orm.like(schema.feedback.userId, `${ID_PREFIX}%`));
    }
  }
  async function cleanUp() {
    await clearFeedback();
    await dbModule.db.delete(schema.user).where(orm.like(schema.user.id, `${ID_PREFIX}%`));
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
      .values([OWNER, BEN, CARLA].map((id) => ({ id, name: "Test", email: `${id}@example.test` })));
  });

  afterAll(async () => {
    if (!orm) return;
    await cleanUp();
    expect(await dbModule.db.select().from(schema.user).where(orm.like(schema.user.id, `${ID_PREFIX}%`))).toEqual([]);
  });

  beforeEach(async () => {
    expect(schema.feedback, "trip-schema.ts has the feedback table").toBeDefined();
    try {
      feedback = await import("./feedback");
    } catch (error) {
      expect.fail(`src/lib/feedback.ts can't be used: ${error}`);
    }
    vi.stubEnv("OWNER_USER_ID", OWNER);
    await clearFeedback();
  });

  const input = { kind: "bug", message: "The amount box jumps.", screen: "costs", device: "Android, Chrome" } as const;
  const send = (userId: string, name: string, message = input.message as string) =>
    feedback.sendFeedback(userId, rowId(name), { ...input, message });

  // Rows a person sent some hours ago, by the database's clock, which the limit goes by.
  async function sentEarlier(userId: string, count: number, hoursAgo: number) {
    await dbModule.db.insert(schema.feedback).values(
      Array.from({ length: count }, (_, index) => ({
        ...input,
        id: rowId(`${hoursAgo}h-${index}`),
        userId,
        createdAt: orm.sql`now() - make_interval(hours => ${hoursAgo}::int)`,
      })),
    );
  }
  const rowsOf = (userId: string) =>
    dbModule.db.select().from(schema.feedback).where(orm.eq(schema.feedback.userId, userId));

  it("lists only the person's own feedback, newest first", async () => {
    await sentEarlier(BEN, 1, 2);
    await send(BEN, "new");
    await send(CARLA, "hers");
    const ids = async (userId: string) => (await feedback.listMyFeedback(userId)).map((row: { id: string }) => row.id);
    expect(await ids(BEN)).toEqual([rowId("new"), rowId("2h-0")]);
    expect(await ids(CARLA)).toEqual([rowId("hers")]);
    expect(await ids(OWNER)).toEqual([]); // the owner's own list is no inbox
  });

  describe("the inbox", () => {
    const answer = { status: "planned", reply: "Good idea." } as const;
    const mine = (inbox: { items: { id: string }[] } | null) =>
      inbox?.items.map((row) => row.id).filter((id) => id.endsWith(RUN));

    it("opens for the owner, without an email in it, and saves the owner's answer", async () => {
      await send(BEN, "one");
      const inbox = await feedback.listInbox(OWNER, "new");
      const item = await feedback.getInboxItem(OWNER, rowId("one"));
      expect(mine(inbox)).toEqual([rowId("one")]);
      expect(item).toMatchObject({ id: rowId("one"), message: input.message });
      expect(JSON.stringify([inbox, item])).not.toContain("@example.test");

      expect(await feedback.answerFeedback(OWNER, rowId("one"), answer)).toEqual({ replied: true });
      expect(await rowsOf(BEN)).toEqual([expect.objectContaining(answer)]);
      expect(mine(await feedback.listInbox(OWNER, "new"))).toEqual([]);
      expect(mine(await feedback.listInbox(OWNER, "planned"))).toEqual([rowId("one")]);
    });

    it.each([
      ["the sender", BEN, OWNER],
      ["another person", CARLA, OWNER],
      ["the owner when the setting is missing", OWNER, undefined],
      ["the owner when the setting is empty", OWNER, ""],
      ["the owner when the setting is only spaces", OWNER, "  "],
      ["an empty id when the setting is empty", "", ""],
    ])("is closed to %s, and nothing changes", async (_, userId, setting) => {
      await send(BEN, "one");
      const before = await rowsOf(BEN);
      expect(before).toHaveLength(1);
      vi.stubEnv("OWNER_USER_ID", setting);
      expect(await feedback.listInbox(userId, "new")).toBeNull();
      expect(await feedback.getInboxItem(userId, rowId("one"))).toBeNull();
      expect(await feedback.answerFeedback(userId, rowId("one"), answer)).toBeNull();
      expect(await rowsOf(BEN)).toEqual(before);
    });

    it("counts only a new or changed reply as a reply", async () => {
      await send(BEN, "one");
      const replied = async (status: "new" | "planned" | "fixed", reply: string | null) =>
        (await feedback.answerFeedback(OWNER, rowId("one"), { status, reply }))?.replied;
      expect(await replied("planned", null)).toBe(false); // the status alone
      expect(await replied("planned", "Good idea.")).toBe(true);
      expect(await replied("fixed", "Good idea.")).toBe(false); // the same reply again
      expect(await replied("fixed", "It's in now.")).toBe(true);
      expect(await replied("fixed", null)).toBe(false); // taken away
      expect(await rowsOf(BEN)).toEqual([expect.objectContaining({ status: "fixed", reply: null })]);
    });
  });

  describe("how much one person can send", () => {
    it("saves the same form once when it is sent twice, also at the same moment", async () => {
      expect(await send(BEN, "one")).toBe("ok");
      expect(await send(BEN, "one", "Other words.")).toBe("repeat");
      expect((await Promise.all([send(BEN, "two"), send(BEN, "two")])).sort()).toEqual(["ok", "repeat"]);
      const rows = await rowsOf(BEN);
      expect(rows.map((row: { id: string }) => row.id).sort()).toEqual([rowId("one"), rowId("two")]);
      expect(rows.map((row: { message: string }) => row.message)).toEqual([input.message, input.message]);
    });

    it("takes the 10th in 24 hours, also sent twice, and refuses the 11th", async () => {
      await sentEarlier(BEN, 9, 23);
      await sentEarlier(BEN, 1, 25); // too old to count
      expect(await send(BEN, "tenth")).toBe("ok");
      expect(await send(BEN, "tenth")).toBe("repeat");
      expect(await send(BEN, "eleventh")).toBe("limit");
      expect(await rowsOf(BEN)).toHaveLength(11); // ten that count, and the old one
      expect(await send(CARLA, "hers")).toBe("ok"); // everyone has their own limit
    });

    it("saves one of several sent at the same moment when one place is left", async () => {
      await sentEarlier(BEN, 9, 1);
      const answers = await Promise.all(["a", "b", "c", "d", "e"].map((name) => send(BEN, name)));
      expect(answers.sort()).toEqual(["limit", "limit", "limit", "limit", "ok"]);
      expect(await rowsOf(BEN)).toHaveLength(10);
    });
  });
});
