import { inspect } from "node:util";
import { neonConfig } from "@neondatabase/serverless";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { user } from "@/db/auth-schema";

vi.mock("server-only", () => ({}));

// The app's real database object, Drizzle and Neon client. Only the network is made up, so the
// made-up address is never contacted.
const VALUE = "made-up-private-value";

type Db = typeof import("./db").db;

const calls: [string, (db: Db) => PromiseLike<unknown>][] = [
  ["a select", (db) => db.select().from(user).where(eq(user.id, VALUE))],
  ["an insert", (db) => db.insert(user).values({ id: VALUE, name: VALUE, email: VALUE })],
  ["an update", (db) => db.update(user).set({ name: VALUE }).where(eq(user.id, VALUE))],
  ["a relational query", (db) => db.query.user.findFirst({ where: eq(user.id, VALUE) })],
  ["a raw statement", (db) => db.execute(sql`select ${VALUE}`)],
  ["a count", (db) => db.$count(user, eq(user.id, VALUE))],
  [
    "a batch",
    (db) =>
      db.batch([
        db.insert(user).values({ id: VALUE, name: VALUE, email: VALUE }),
        db.select().from(user).where(eq(user.id, VALUE)),
      ]),
  ],
];

describe("the error a failed database call gives", () => {
  let db: Db;
  let answer: () => Promise<Response>;
  let sent: string[];
  const originalFetch = neonConfig.fetchFunction;

  beforeAll(async () => {
    vi.stubEnv("DATABASE_URL", "postgresql://made:up@db.invalid/test");
    vi.stubEnv("PREVIEW_DATABASE_URL", undefined);
    neonConfig.fetchFunction = async (_url: string, options: { body: string }) => {
      sent.push(options.body);
      return answer();
    };
    ({ db } = await import("./db"));
  }, 30_000);

  beforeEach(() => {
    sent = [];
  });

  afterAll(() => {
    neonConfig.fetchFunction = originalFetch;
    vi.unstubAllEnvs();
  });

  async function errorOf(call: (db: Db) => PromiseLike<unknown>) {
    const error: unknown = await call(db).then(
      () => expect.fail("the call should have failed"),
      (reason: unknown) => reason,
    );
    expect(sent.join(), "the value was part of the query").toContain(VALUE);
    return { code: (error as { code?: string }).code, shown: inspect(error, { depth: 9, showHidden: true }) };
  }

  it.each(calls)("holds the database's code and no value, for %s", async (_name, call) => {
    answer = async () =>
      Response.json(
        { message: `refused ${VALUE}`, code: "23505", detail: `Key (id)=(${VALUE}) already exists.` },
        { status: 400 },
      );
    const { code, shown } = await errorOf(call);
    expect(code).toBe("23505");
    expect(shown).not.toContain(VALUE);
  });

  it("holds the connection's code and no value when the database can't be reached", async () => {
    answer = async () => {
      throw new TypeError(`fetch failed ${VALUE}`, {
        cause: Object.assign(new Error(`connect ${VALUE}`), { code: "ECONNREFUSED" }),
      });
    };
    const { code, shown } = await errorOf(calls[0]![1]);
    expect(code).toBe("ECONNREFUSED");
    expect(shown).not.toContain(VALUE);
  });
});
