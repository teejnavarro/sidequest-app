import "server-only";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { db } from "@/lib/db";
import { safeErrorLabels } from "@/lib/safe-error";
import * as schema from "@/db/auth-schema";

// Better Auth's logs can carry query values, including session tokens. This keeps
// what a log needs for debugging and drops the rest.
export function writeAuthLog(level: string, message: unknown, ...details: unknown[]) {
  const text =
    typeof message === "string"
      ? message.split(/failed query|params:/i)[0].trim()
      : "Error";
  const labels = [message, ...details].flatMap(safeErrorLabels);
  const line = `[auth] ${text}${labels.length ? ` (${labels.join(", ")})` : ""}`;

  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.log(line);
}

// Sign-in only needs to know who someone is, so Google's tokens are not kept. Both account
// hooks are needed: every later sign-in updates the row with fresh tokens.
const noGoogleTokens = async () => ({
  data: {
    accessToken: null,
    refreshToken: null,
    idToken: null,
    accessTokenExpiresAt: null,
    refreshTokenExpiresAt: null,
  },
});

export const auth = betterAuth({
  baseURL: process.env.BETTER_AUTH_URL,
  logger: { log: writeAuthLog },
  database: drizzleAdapter(db, { provider: "pg", schema }),
  // Name changes go through our own form, which applies the display name rules.
  disabledPaths: ["/update-user"],
  socialProviders: {
    google: {
      clientId: process.env.GOOGLE_CLIENT_ID as string,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET as string,
      prompt: "select_account",
    },
  },
  databaseHooks: {
    session: { create: { before: async () => ({ data: { ipAddress: null, userAgent: null } }) } },
    account: { create: { before: noGoogleTokens }, update: { before: noGoogleTokens } },
  },
  // Keep last: lets Server Actions set cookies.
  plugins: [nextCookies()],
});
