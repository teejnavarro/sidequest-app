// Locks the payment details and QR files that are not locked, or are locked with an older key, and
// removes QR files no account uses. It prints the settings file it used and counts, never an address, an id, a path
// or a value.
//
//   node --conditions=react-server scripts/lock-payment-details.mjs                   counts only
//   node --conditions=react-server scripts/lock-payment-details.mjs --apply           locks
//   node --conditions=react-server scripts/lock-payment-details.mjs --delete-unused   removes
//
// Run it from the project folder. It reads DATABASE_URL, BLOB_READ_WRITE_TOKEN and PAYMENT_KEYS
// from .env.development.local, or from the file named in DB_ENV_FILE, and from nowhere else.
// Production needs the owner's OK, and the new code must be live there first: the old code shows
// locked text as it is and saves new details unlocked.
//
// A new key: put it first in PAYMENT_KEYS and keep the old one behind it ("v2=...,v1=..."), make
// that live, save one account's payment details in the app, then run this. Take the old key out
// only when nothing is counted under an older key.
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { neon } from "@neondatabase/serverless";
import { del, get, list, put } from "@vercel/blob";
import { lockAccountText, lockQr, looksLocked, openAccountText, openQr, parsePaymentKeys } from "../src/lib/payment-lock.ts";

const HOUR = 60 * 60 * 1000;

// What one row holds now. `plain` is the opened texts, `oldTexts` how many of them are locked with
// an older key than the first, and `oldQr` says the same of the file. `bytes` is the picture.
async function inspect(row, store, keys) {
  const stored = { bankName: row.bank_name, accountName: row.account_name, number: row.account_number };
  const values = Object.values(stored).filter((value) => value !== null);
  const opened = openAccountText(row.id, stored, keys);
  // "mixed": not all locked and not a whole older row, so someone changed it.
  const texts = opened?.state ?? (values.every(looksLocked) ? "unopenable" : "mixed");
  const first = `${keys[0].name}:`;
  const oldTexts = texts === "locked" ? values.filter((value) => !value.startsWith(first)).length : 0;
  const seen = { stored, values, texts, oldTexts, plain: opened };

  if (row.qr_path === null) return { ...seen, qr: "none" };
  let bytes;
  try {
    bytes = await store.read(row.qr_path);
  } catch {
    return { ...seen, qr: "unread" };
  }
  if (bytes === null) return { ...seen, qr: "missing" };
  const picture = openQr(row.id, row.qr_path, bytes, keys);
  if (picture) {
    const oldQr = picture.state === "locked" && !Buffer.from(bytes).toString("latin1", 0, first.length).startsWith(first);
    return { ...seen, qr: picture.state, oldQr, bytes: picture.bytes };
  }
  const shaped = row.qr_path.endsWith(".bin") || looksLocked(Buffer.from(bytes.subarray(0, 24)).toString("latin1"));
  return { ...seen, qr: shaped ? "unopenable" : "other" };
}

async function readRows(sql, store, keys, userPrefix) {
  const rows = await sql`SELECT id, bank_name, account_name, account_number, qr_path
    FROM payment_account WHERE starts_with(user_id, ${userPrefix})`;
  const seen = [];
  for (const row of rows) seen.push({ row, ...(await inspect(row, store, keys)) });
  return seen;
}

function countsOf(seen) {
  const texts = (test) => seen.reduce((sum, item) => sum + item.values.filter((value) => test(item, value)).length, 0);
  const files = (state) => seen.filter((item) => item.qr === state).length;
  return {
    accounts: seen.length,
    "texts locked": texts((item, value) => item.texts !== "unopenable" && looksLocked(value)),
    "texts not locked": texts((_item, value) => !looksLocked(value)),
    "texts locked with an older key": seen.reduce((sum, item) => sum + item.oldTexts, 0),
    "texts that can't be opened": texts((item) => item.texts === "unopenable"),
    "accounts mixed or damaged": seen.filter((item) => item.texts === "mixed").length,
    "QR files locked": files("locked"),
    "QR files locked with an older key": seen.filter((item) => item.oldQr).length,
    "QR files not locked": files("plain"),
    "QR files missing": files("missing"),
    "QR files that can't be opened": files("unopenable"),
    "QR files that are neither locked nor a picture": files("other"),
    "QR files that could not be read": files("unread"),
  };
}

// Locks one account with the first key, texts and picture each only if they need it. The new picture is stored and read back before the row changes, the row
// changes only if nobody saved it since it was read, and the old picture goes last.
async function lockRow(item, { sql, store, keys }) {
  const { row, stored, texts, oldTexts, plain, qr, oldQr, bytes } = item;
  if (texts === "mixed" || qr === "other") return "skipped";
  if (qr === "unread") return "failed";
  const lockTexts = texts === "plain" || oldTexts > 0;
  const lockFile = qr === "plain" || oldQr;
  if (!lockTexts && !lockFile) return "nothing";

  const next = lockTexts ? lockAccountText(row.id, plain, keys) : stored;
  let newPath = null;
  if (lockFile) {
    newPath = await store.put(lockQr(row.id, bytes, keys));
    const back = await store.read(newPath);
    const check = back && openQr(row.id, newPath, back, keys);
    if (!check || !Buffer.from(check.bytes).equals(Buffer.from(bytes))) return "failed";
  }

  // If this throws, the row may or may not have been saved, so no file is deleted.
  const updated = await sql`UPDATE payment_account
    SET bank_name = ${next.bankName}, account_name = ${next.accountName},
      account_number = ${next.number}, qr_path = ${newPath ?? row.qr_path}
    WHERE id = ${row.id}
      AND bank_name IS NOT DISTINCT FROM ${row.bank_name}
      AND account_name IS NOT DISTINCT FROM ${row.account_name}
      AND account_number IS NOT DISTINCT FROM ${row.account_number}
      AND qr_path IS NOT DISTINCT FROM ${row.qr_path}
    RETURNING id`;
  if (updated.length !== 1) {
    if (newPath) await store.remove(newPath);
    return "meanwhile";
  }
  if (newPath) await store.remove(row.qr_path);
  return "locked";
}

// Counts, and with `apply` locks what is plain or under an older key. Refuses to write unless the
// first key opens texts already locked with it and nothing locked fails to open: that proves the
// first key is the app's key.
export async function lockPaymentDetails({ sql, store, keys, apply, userPrefix }) {
  const seen = await readRows(sql, store, keys, userPrefix);
  const before = countsOf(seen);
  if (!apply) return { before };
  const proven = seen.some((item) => item.texts === "locked" && item.oldTexts === 0);
  if (!proven || seen.some((item) => item.texts === "unopenable" || item.qr === "unopenable")) {
    return { before, refused: true };
  }

  const done = { locked: 0, nothing: 0, skipped: 0, meanwhile: 0, failed: 0 };
  for (const item of seen) {
    try {
      done[await lockRow(item, { sql, store, keys })] += 1;
    } catch {
      done.failed += 1; // the next row goes on; a file left over is removed by --delete-unused
    }
  }
  return { before, done, after: countsOf(await readRows(sql, store, keys, userPrefix)) };
}

// Removes the files in qr/ that no account uses. The files are listed before the rows are read,
// so a file saved in between counts as used, and a file under an hour old stays, because the app
// uploads before it writes the row.
export async function deleteUnusedQrFiles({ sql, store, apply, now }) {
  const files = await store.list();
  const rows = await sql`SELECT qr_path FROM payment_account WHERE qr_path IS NOT NULL`;
  const used = new Set(rows.map((row) => row.qr_path));
  const unused = files.filter((file) => !used.has(file.path));
  const old = unused.filter((file) => now - file.uploadedAt >= HOUR);
  // Accounts have pictures and none of them is here: this is not their store.
  const refused = used.size > 0 && !files.some((file) => used.has(file.path));
  const result = { unused: unused.length, tooNew: unused.length - old.length, refused, deleted: 0, failed: 0 };
  if (!apply || refused) return result;
  for (const file of old) {
    try {
      await store.remove(file.path);
      result.deleted += 1;
    } catch {
      result.failed += 1;
    }
  }
  return result;
}

// The private image store, with the token from the settings file on every call.
function blobStore(token) {
  return {
    async read(path) {
      const file = await get(path, { access: "private", token, useCache: false });
      if (file === null) return null;
      if (file.statusCode !== 200) throw new Error("unexpected answer");
      return new Uint8Array(await new Response(file.stream).arrayBuffer());
    },
    async put(bytes) {
      const file = await put(`qr/${crypto.randomUUID()}.bin`, Buffer.from(bytes), {
        access: "private",
        contentType: "application/octet-stream",
        addRandomSuffix: false,
        token,
      });
      return file.pathname;
    },
    remove: (path) => del(path, { token }),
    async list() {
      const files = [];
      let cursor;
      do {
        const page = await list({ prefix: "qr/", cursor, token });
        files.push(...page.blobs.map((blob) => ({ path: blob.pathname, uploadedAt: blob.uploadedAt })));
        cursor = page.hasMore ? page.cursor : undefined;
      } while (cursor);
      return files;
    },
  };
}

const say = (line) => process.stdout.write(`${line}\n`);
const sayCounts = (title, counts) => say([title, ...Object.entries(counts).map(([name, n]) => `  ${name}: ${n}`)].join("\n"));
function stop(line) {
  say(line);
  process.exitCode = 1;
}

async function main() {
  const apply = process.argv.includes("--apply");
  const remove = process.argv.includes("--delete-unused");
  if (apply && remove) return stop("Stopped: choose --apply or --delete-unused, not both. Nothing was contacted.");

  const file = process.env.DB_ENV_FILE || ".env.development.local";
  let env;
  try {
    env = parseEnv(readFileSync(file, "utf8"));
  } catch {
    return stop(`Stopped: could not read ${file}. Nothing was contacted.`);
  }
  for (const name of ["DATABASE_URL", "BLOB_READ_WRITE_TOKEN", "PAYMENT_KEYS"]) {
    if (!env[name]) return stop(`Stopped: no ${name} in ${file}. Nothing was contacted.`);
  }
  // The errors would quote the values, so they are dropped.
  let sql, keys;
  try {
    sql = neon(env.DATABASE_URL);
  } catch {
    return stop(`Stopped: no usable DATABASE_URL in ${file}. Nothing was contacted.`);
  }
  try {
    keys = parsePaymentKeys(env.PAYMENT_KEYS);
  } catch {
    return stop(`Stopped: no usable PAYMENT_KEYS in ${file}. Nothing was contacted.`);
  }
  const store = blobStore(env.BLOB_READ_WRITE_TOKEN);

  say(`Settings file: ${file}`);
  try {
    if (remove) {
      const result = await deleteUnusedQrFiles({ sql, store, apply: true, now: new Date() });
      if (result.refused) {
        return stop("Stopped: none of the files accounts use is in this store, so it is the wrong one. Nothing was deleted.");
      }
      sayCounts("Unused files:", {
        "files in qr/ no account uses": result.unused,
        "too new to judge": result.tooNew,
        deleted: result.deleted,
        failed: result.failed,
      });
      if (result.failed) process.exitCode = 1;
      return;
    }

    const result = await lockPaymentDetails({ sql, store, keys, apply, userPrefix: "" });
    const { unused, tooNew } = await deleteUnusedQrFiles({ sql, store, apply: false, now: new Date() });
    const files = { "files in qr/ no account uses": unused, "of those, too new to judge": tooNew };
    if (!apply) return sayCounts("Counts:", { ...result.before, ...files });

    sayCounts("Counts before:", result.before);
    if (result.refused) {
      return stop(
        "Stopped: the key is not proven. No account locked with the first key opens, or something locked can't be opened. " +
          "Save one account's payment details in the app with the new key live, then run this again. Nothing was changed.",
      );
    }
    const { done, after } = result;
    sayCounts("This run:", {
      "accounts changed": done.locked,
      "accounts skipped, mixed or damaged": done.skipped,
      "changed meanwhile, run again": done.meanwhile,
      failed: done.failed,
    });
    sayCounts("Counts after:", { ...after, ...files });
    const open = [
      "texts not locked",
      "texts locked with an older key",
      "QR files not locked",
      "QR files locked with an older key",
      "QR files that are neither locked nor a picture",
      "QR files that could not be read",
    ];
    if (done.failed || done.meanwhile || done.skipped || open.some((name) => after[name] > 0)) process.exitCode = 1;
  } catch {
    stop("Stopped: a database or store request failed.");
  }
}

if (import.meta.main) await main();
