// Empties the internet addresses, browser types and Google tokens that older sign-ins left
// behind. It prints the settings file it used and counts, never an address, an id or a value.
//
//   node scripts/empty-sign-in-data.mjs           counts only
//   node scripts/empty-sign-in-data.mjs --apply   empties the fields
//
// Run it from the project folder. It reads DATABASE_URL from .env.development.local, or from
// the file named in DB_ENV_FILE, and from nowhere else.
// Production needs the owner's OK, and the new sign-in code must be live there first:
// the old code would fill the fields again.
import { readFileSync } from "node:fs";
import { format, parseEnv } from "node:util";
import { neon } from "@neondatabase/serverless";

const countRows = (sql) => [
  sql`SELECT count(*)::int AS "sessions",
             count(ip_address)::int AS "sessions with an address",
             count(user_agent)::int AS "sessions with a browser type"
        FROM "session"`,
  sql`SELECT count(*)::int AS "accounts",
             count(access_token)::int AS "accounts with an access token",
             count(refresh_token)::int AS "accounts with a refresh token",
             count(id_token)::int AS "accounts with an ID token",
             count(access_token_expires_at)::int AS "accounts with an access token expiry",
             count(refresh_token_expires_at)::int AS "accounts with a refresh token expiry"
        FROM "account"`,
];

// Only the listed columns are set, so updated_at and everything else stay as they were.
const emptyRows = (sql) => [
  sql`UPDATE "session" SET ip_address = NULL, user_agent = NULL
       WHERE ip_address IS NOT NULL OR user_agent IS NOT NULL`,
  sql`UPDATE "account"
         SET access_token = NULL, refresh_token = NULL, id_token = NULL,
             access_token_expires_at = NULL, refresh_token_expires_at = NULL
       WHERE access_token IS NOT NULL OR refresh_token IS NOT NULL OR id_token IS NOT NULL
          OR access_token_expires_at IS NOT NULL OR refresh_token_expires_at IS NOT NULL`,
];

const merged = ([[sessions], [accounts]]) => ({ ...sessions, ...accounts });

export async function emptySignInData(sql, { apply }) {
  if (!apply) return { before: merged(await Promise.all(countRows(sql))) };
  const results = await sql.transaction([...countRows(sql), ...emptyRows(sql), ...countRows(sql)]);
  return { before: merged(results.slice(0, 2)), after: merged(results.slice(-2)) };
}

async function main() {
  const file = process.env.DB_ENV_FILE || ".env.development.local";
  const stop = (line) => {
    console.error(line);
    process.exitCode = 1;
  };

  let address;
  try {
    address = parseEnv(readFileSync(file, "utf8")).DATABASE_URL;
  } catch {
    return stop(`Stopped: could not read ${file}. Nothing was contacted.`);
  }
  let sql;
  try {
    sql = neon(address);
  } catch {
    // The error would quote the address, so it is dropped.
    return stop(`Stopped: no usable DATABASE_URL in ${file}. Nothing was contacted.`);
  }

  process.stdout.write(`Settings file: ${file}\n`);
  try {
    const { before, after } = await emptySignInData(sql, { apply: process.argv.includes("--apply") });
    process.stdout.write(`${format("Counts:", before)}\n`);
    if (after) process.stdout.write(`${format("Counts after emptying:", after)}\n`);
  } catch {
    stop("Stopped: the database request failed.");
  }
}

if (import.meta.main) await main();
