import { beforeEach, describe, expect, it, vi } from "vitest";

// A phone erases everything it saved when this route says nobody is signed in, so it may say so
// only when that is really true. src/lib/saved-copy.dev-db.test.ts covers the signed-in answer.

const mocks = vi.hoisted(() => ({ getSession: vi.fn() }));

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("@/lib/auth", () => ({ auth: { api: { getSession: mocks.getSession } } }));
// The real query builder over a database that is never reached: no answer here needs a row.
vi.mock("@/lib/db", async () => {
  const { drizzle } = await import("drizzle-orm/neon-http");
  const client = async () => ({ rows: [], fields: [], rowCount: 0 });
  return { db: drizzle(client as never) };
});

async function call(): Promise<Response> {
  let route;
  try {
    route = await import("./route");
  } catch (error) {
    return expect.fail(`src/app/saved-trips/route.ts can't be loaded: ${error}`);
  }
  const GET = route.GET as (request: Request) => Promise<Response>;
  return GET(new Request("http://localhost/saved-trips"));
}

beforeEach(() => {
  vi.resetAllMocks();
});

describe("GET saved-trips", () => {
  it("answers 401 with signedIn false when nobody is signed in, never cached", async () => {
    mocks.getSession.mockResolvedValue(null);
    const response = await call();
    expect(response.status).toBe(401);
    expect(await response.json()).toStrictEqual({ signedIn: false });
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff");
  });

  it("does not say signed out when the check itself fails", async () => {
    await call(); // the route is there; without this, a missing route would look like a failed check
    mocks.getSession.mockRejectedValue(new Error("database unreachable"));
    // Throwing makes Next.js answer 500, so both ways of failing are fine.
    const status = await call().then(
      (response) => response.status,
      () => 500,
    );
    expect(status).toBeGreaterThanOrEqual(500);
  });
});
