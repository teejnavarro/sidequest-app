import { neonConfig } from "@neondatabase/serverless";
import { betterAuth } from "better-auth";
import { memoryAdapter } from "better-auth/adapters/memory";
import { DrizzleQueryError } from "drizzle-orm/errors";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const BASE = "http://localhost:3000";
const SECRET = "made-up-test-secret-made-up-test-secret";

function post(path: string, body: unknown) {
  return new Request(`${BASE}/api/auth${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: BASE },
    body: JSON.stringify(body),
  });
}

// The real app config. These requests are refused before any database call,
// so the made-up address below is never contacted.
describe("auth config", () => {
  let auth: typeof import("./auth").auth;

  beforeAll(async () => {
    vi.stubEnv("DATABASE_URL", "postgresql://test:test@db.invalid/test");
    vi.stubEnv("BETTER_AUTH_URL", BASE);
    vi.stubEnv("BETTER_AUTH_SECRET", SECRET);
    vi.stubEnv("GOOGLE_CLIENT_ID", "made-up-id");
    vi.stubEnv("GOOGLE_CLIENT_SECRET", "made-up-value");
    ({ auth } = await import("./auth"));
  });

  it("keeps the public profile update address closed", async () => {
    for (const path of ["/update-user", "/update-user/"]) {
      const res = await auth.handler(post(path, { name: "x".repeat(100) }));
      expect(res.status).toBe(404);
    }
  });

  it("has password sign-in switched off", async () => {
    expect(auth.options).not.toHaveProperty("emailAndPassword");
    const credentials = { name: "Maya Cruz", email: "maya@example.test", password: "made-up-pass-123" };
    for (const path of ["/sign-up/email", "/sign-in/email", "/request-password-reset"]) {
      const res = await auth.handler(post(path, credentials));
      expect(res.status).toBe(400);
    }
  });

  it("only offers Google", () => {
    expect(Object.keys(auth.options.socialProviders)).toEqual(["google"]);
  });
});

// The real app config with only the database swapped for an in-memory one. Google's token
// answer is made up, and any other network request fails the test.
describe("signing in with Google", () => {
  type Row = Record<string, unknown>;
  const IP = "203.0.113.7";
  const PHONE = "Mozilla/5.0 (iPhone; made-up test phone)";
  let auth: typeof import("./auth").auth;

  beforeAll(async () => {
    vi.stubEnv("DATABASE_URL", "postgresql://test:test@db.invalid/test");
    vi.stubEnv("BETTER_AUTH_URL", BASE);
    vi.stubEnv("BETTER_AUTH_SECRET", SECRET);
    vi.stubEnv("GOOGLE_CLIENT_ID", "made-up-id");
    vi.stubEnv("GOOGLE_CLIENT_SECRET", "made-up-value");
    ({ auth } = await import("./auth"));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const cookiesFrom = (res: Response) =>
    res.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");

  // What Google sends back, with different tokens each time.
  function googleAnswer(round: string) {
    const part = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
    const now = Math.floor(Date.now() / 1000);
    const claims = {
      iss: "https://accounts.google.com",
      aud: "made-up-id",
      sub: "made-up-google-id",
      email: "maya@example.test",
      email_verified: true,
      name: "Maya Cruz",
      iat: now,
      exp: now + 3600,
    };
    return Response.json({
      token_type: "Bearer",
      access_token: `made-up-access-${round}`,
      refresh_token: `made-up-refresh-${round}`,
      id_token: `${part({ alg: "RS256", typ: "JWT" })}.${part(claims)}.${round}`,
      expires_in: 3600,
      refresh_token_expires_in: 7200,
      scope: "openid email profile",
    });
  }

  it("keeps no address, browser type or Google token, and still signs in and out", async () => {
    const tables: Record<string, Row[]> = { user: [], session: [], account: [], verification: [] };
    const app = betterAuth({ ...auth.options, database: memoryAdapter(tables) });
    const personFor = async (cookie: string) =>
      (await app.api.getSession({ headers: new Headers({ cookie }) }))?.user.email ?? null;

    async function signIn(round: string) {
      vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
        const url = input instanceof Request ? input.url : String(input);
        if (url !== "https://oauth2.googleapis.com/token") throw new Error(`Unexpected request to ${url}`);
        return googleAnswer(round);
      });
      const start = await app.handler(post("/sign-in/social", { provider: "google", callbackURL: "/trips" }));
      const state = new URL((await start.json()).url).searchParams.get("state");
      const back = await app.handler(
        new Request(`${BASE}/api/auth/callback/google?code=made-up-code&state=${state}`, {
          headers: { cookie: cookiesFrom(start), "x-forwarded-for": IP, "user-agent": PHONE },
        }),
      );
      expect(back.headers.get("location")).toBe("/trips");
      return cookiesFrom(back);
    }

    // The columns this app must leave empty, plus scope to show the row really was written.
    const stored = () => ({
      sessions: tables.session.map(({ ipAddress, userAgent }) => ({ ipAddress, userAgent })),
      accounts: tables.account.map((row) => ({
        scope: row.scope,
        accessToken: row.accessToken,
        refreshToken: row.refreshToken,
        idToken: row.idToken,
        accessTokenExpiresAt: row.accessTokenExpiresAt,
        refreshTokenExpiresAt: row.refreshTokenExpiresAt,
      })),
    });

    const firstCookie = await signIn("first");
    const afterFirst = stored();
    expect(await personFor(firstCookie)).toBe("maya@example.test");

    // Every later sign-in updates the same account row with fresh tokens.
    const secondCookie = await signIn("second");
    const afterSecond = stored();
    expect(await personFor(secondCookie)).toBe("maya@example.test");

    const signOut = await app.handler(
      new Request(`${BASE}/api/auth/sign-out`, { method: "POST", headers: { origin: BASE, cookie: secondCookie } }),
    );
    expect(signOut.status).toBe(200);
    expect(await personFor(secondCookie)).toBeNull();

    const emptySession = { ipAddress: null, userAgent: null };
    const emptyAccount = {
      scope: "openid,email,profile",
      accessToken: null,
      refreshToken: null,
      idToken: null,
      accessTokenExpiresAt: null,
      refreshTokenExpiresAt: null,
    };
    expect({ afterFirst, afterSecond }).toEqual({
      afterFirst: { sessions: [emptySession], accounts: [emptyAccount] },
      afterSecond: { sessions: [emptySession, emptySession], accounts: [emptyAccount] },
    });
  });
});

describe("auth logs", () => {
  const TOKEN = "made-up-session-token-1234567890";
  const hanging = Object.assign(new Error("fetch() rejects when the prerender is complete"), {
    digest: "HANGING_PROMISE_REJECTION",
  });
  const failed = new DrizzleQueryError('select * from "session" where token = $1', [TOKEN], hanging);

  function captureLogs() {
    return (["error", "warn", "log"] as const).map((level) =>
      vi.spyOn(console, level).mockImplementation(() => {}),
    );
  }
  const printed = (spies: ReturnType<typeof captureLogs>) =>
    JSON.stringify(spies.flatMap((spy) => spy.mock.calls));

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("drops tokens from a real failed-query error going through Better Auth's logger", async () => {
    vi.stubEnv("DATABASE_URL", "postgresql://test:test@db.invalid/test");
    vi.stubEnv("BETTER_AUTH_URL", BASE);
    vi.stubEnv("BETTER_AUTH_SECRET", SECRET);
    const { auth } = await import("./auth");
    const { logger } = await auth.$context;
    const spies = captureLogs();

    logger.error("INTERNAL_SERVER_ERROR", failed);

    const output = printed(spies);
    expect(output).not.toContain(TOKEN);
    expect(output).not.toContain("select");
    expect(output).toContain("INTERNAL_SERVER_ERROR");
    expect(output).toContain("HANGING_PROMISE_REJECTION");
  });

  it("names the reason a database call failed, without the SQL or its values", async () => {
    vi.stubEnv("DATABASE_URL", "postgresql://test:test@db.invalid/test");
    const { writeAuthLog } = await import("./auth");
    const { db } = await import("./db");
    const originalFetch = neonConfig.fetchFunction;
    neonConfig.fetchFunction = () => Promise.reject(hanging);
    const lookup = db.query.session.findFirst({ where: (session, { eq }) => eq(session.token, TOKEN) });
    const error: unknown = await lookup
      .then(() => expect.fail("the lookup should have failed"), (reason: unknown) => reason)
      .finally(() => {
        neonConfig.fetchFunction = originalFetch;
      });
    const spies = captureLogs();

    writeAuthLog("error", "INTERNAL_SERVER_ERROR", error);

    const output = printed(spies);
    expect(output).toContain("HANGING_PROMISE_REJECTION");
    expect(output).not.toContain(TOKEN);
    expect(output).not.toContain("select");
  });

  it("drops tokens when the error itself is passed as the message", async () => {
    const { writeAuthLog } = await import("./auth");
    const spies = captureLogs();
    writeAuthLog("error", failed);
    expect(printed(spies)).not.toContain(TOKEN);
  });

  it("drops tokens from message text, plain details and nested causes", async () => {
    const { writeAuthLog } = await import("./auth");
    const spies = captureLogs();
    writeAuthLog("warn", `Lookup broke. Failed query: select 1\nparams: ${TOKEN}`, TOKEN, {
      token: TOKEN,
    });
    writeAuthLog("error", "Outer", new Error("Outer", { cause: failed }));
    const output = printed(spies);
    expect(output).not.toContain(TOKEN);
    expect(output).toContain("Lookup broke.");
    expect(output).toContain("HANGING_PROMISE_REJECTION");
  });

  it("does not repeat a code or name that is shaped like a token", async () => {
    const { writeAuthLog } = await import("./auth");
    const spies = captureLogs();
    writeAuthLog("error", "Oops", Object.assign(new Error("x"), { code: TOKEN, name: TOKEN }));
    expect(printed(spies)).not.toContain(TOKEN);
  });
});

// The profile form relies on this: closing the public address must not stop
// our own server code from saving. Uses a throwaway in-memory database, and
// password sign-up only to get a test session; the real app has it switched off.
describe("closing /update-user", () => {
  it("still lets server code update the name", async () => {
    const tables = { user: [], session: [], account: [], verification: [] };
    const testAuth = betterAuth({
      baseURL: BASE,
      secret: SECRET,
      database: memoryAdapter(tables),
      emailAndPassword: { enabled: true },
      disabledPaths: ["/update-user"],
    });

    const signUp = await testAuth.api.signUpEmail({
      body: { name: "Maya Cruz", email: "maya@example.test", password: "made-up-pass-123" },
      returnHeaders: true,
    });
    const cookie = signUp.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
    const headers = new Headers({ cookie });

    await testAuth.api.updateUser({ body: { name: "Maya C" }, headers });

    const session = await testAuth.api.getSession({ headers });
    expect(session?.user.name).toBe("Maya C");

    const blocked = new Request(`${BASE}/api/auth/update-user`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: BASE, cookie },
      body: JSON.stringify({ name: "Bypass" }),
    });
    expect((await testAuth.handler(blocked)).status).toBe(404);
    expect((await testAuth.api.getSession({ headers }))?.user.name).toBe("Maya C");
  });
});
