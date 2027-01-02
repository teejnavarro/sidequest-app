import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { neon } from "@neondatabase/serverless";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// Runs scripts/lock-payment-details.mjs against the real dev database, on made-up accounts that
// are deleted afterwards. Run with: npm.cmd run test:dev-db
//
// Safety rules (the same as payments.dev-db.test.ts, and more, because this script writes):
// - The address comes from .env.development.local and nowhere else. Nothing prints it.
// - The key is made up for each test, so locking anyone else's row would make it unreadable. Every
//   run is limited by `userPrefix`, and `watched` below also refuses any write that doesn't name
//   one of this test's own accounts.
// - The image store is a list in memory. The real store is never contacted.
//
// What the script is given (the shapes these tests rely on):
// - sql: the function `neon(address)` returns, used as a template or through sql.query, with each
//   account changed by its own statement that carries its id as a value (no transaction).
// - store.read(path): the bytes, or null when the file is missing.
// - store.put(bytes): saves a locked QR under a new name ending in .bin and returns that path.
// - store.remove(path): deletes one file.
// - store.list(): every file in qr/ as { path, uploadedAt: Date }[].
// - keys: what parsePaymentKeys returned. now: a Date.
// How a refusal is reported is up to the script (a result or an error); the tests look only at
// the rows and files that are left.

vi.mock("server-only", () => ({}));

const ID_PREFIX = "qa-dev-lock-";
const RUN = crypto.randomUUID();
const FIELDS = ["bank_name", "account_name", "account_number", "qr_path"] as const;
const TIMEOUT = 60_000;

type Row = Record<string, string | null>;
type Lock = typeof import("./payment-lock");
type Keys = ReturnType<Lock["parsePaymentKeys"]>;
type Sql = ReturnType<typeof neon>;

const bank = { bankName: "BDO", accountName: "Maya Test", number: "001234567890" };
const wallet = { bankName: null, accountName: "Ada Test", number: "09171234567" };
const makePicture = () => new Uint8Array([0xff, 0xd8, 0xff, 0xe0, ...randomBytes(40)]);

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

async function load() {
  try {
    const lock = await import("./payment-lock");
    const script = await import("../../scripts/lock-payment-details.mjs");
    return { ...lock, ...script };
  } catch (error) {
    return expect.fail(`the lock module or scripts/lock-payment-details.mjs can't be loaded: ${error}`);
  }
}

function memoryStore() {
  const files = new Map<string, { bytes: Uint8Array; uploadedAt: Date }>();
  return {
    files,
    add(path: string, bytes: Uint8Array, uploadedAt = new Date("2026-01-01T00:00:00Z")) {
      files.set(path, { bytes, uploadedAt });
      return path;
    },
    contents: () => [...files].map(([path, file]) => [path, Buffer.from(file.bytes).toString("hex")]).sort(),
    read: async (path: string): Promise<Uint8Array | null> => files.get(path)?.bytes ?? null,
    put: async (bytes: Uint8Array): Promise<string> => {
      const path = `qr/${crypto.randomUUID()}.bin`;
      files.set(path, { bytes: Uint8Array.from(bytes), uploadedAt: new Date() });
      return path;
    },
    remove: async (path: string): Promise<void> => {
      files.delete(path);
    },
    list: async () => [...files].map(([path, { uploadedAt }]) => ({ path, uploadedAt })),
  };
}

describe("the locking script on the dev database", () => {
  let sql: Sql;
  let ownIds: string[] = [];
  let strayWrites = 0;

  // The database as the script gets it. `onWrite` can make a write fail, or do something first.
  function watched(onWrite: (write: () => Promise<unknown>) => Promise<unknown> = (write) => write()) {
    const guard = (text: string, values: unknown[], run: () => unknown) => {
      if (!/\b(update|insert|delete|merge|truncate|alter|drop)\b/i.test(text)) return run();
      if (!values.flat().some((value) => ownIds.includes(value as string))) {
        strayWrites += 1;
        return Promise.reject(new Error("this write doesn't name one of the test's own accounts"));
      }
      return onWrite(() => Promise.resolve(run()));
    };
    const tagged = (strings: TemplateStringsArray, ...values: unknown[]) =>
      guard(strings.join(" "), values, () => sql(strings, ...values));
    return Object.assign(tagged, {
      query: (...args: Parameters<Sql["query"]>) => guard(args[0], args[1] ?? [], () => sql.query(...args)),
      transaction: () => Promise.reject(new Error("the script updates one row at a time, without a transaction")),
    }) as unknown as Sql;
  }

  const cleanUp = async () => {
    await sql`DELETE FROM payment_account WHERE starts_with(user_id, ${ID_PREFIX})`;
    await sql`DELETE FROM "user" WHERE starts_with(id, ${ID_PREFIX})`;
  };

  async function addPerson(name: string) {
    const id = `${ID_PREFIX}${name}-${RUN}`;
    await sql`INSERT INTO "user" (id, name, email) VALUES (${id}, 'Maya Test', ${`${id}@example.test`})`;
    return id;
  }

  async function addAccount(
    userId: string,
    name: string,
    texts: { bankName: string | null; accountName: string; number: string },
    qrPath: string | null,
  ) {
    const id = idOf(userId, name);
    ownIds.push(id);
    await sql`INSERT INTO payment_account
        (id, user_id, kind, bank_name, account_name, account_number, qr_path, created_at, updated_at)
      VALUES (${id}, ${userId}, ${texts.bankName === null ? "gcash" : "bank"}, ${texts.bankName},
        ${texts.accountName}, ${texts.number}, ${qrPath}, '2026-01-02 03:04:05.678901', '2026-01-02 03:04:05.678901')`;
    return id;
  }
  const idOf = (userId: string, name: string) => `${userId}-${name}`;

  // Whole rows, with times to the microsecond, by account id.
  async function rowsOf(userId: string): Promise<Record<string, Row>> {
    const rows = (await sql`SELECT to_jsonb(p) AS "row" FROM payment_account p WHERE user_id = ${userId}`) as { row: Row }[];
    return Object.fromEntries(rows.map(({ row }) => [row.id!, row]));
  }

  // What the app would show for a row: its details and its picture.
  async function opened(lock: Lock, keys: Keys, row: Row, store: ReturnType<typeof memoryStore>) {
    const texts = lock.openAccountText(
      row.id!,
      { bankName: row.bank_name!, accountName: row.account_name!, number: row.account_number! },
      keys,
    );
    const file = row.qr_path === null ? null : await store.read(row.qr_path!);
    const qr = file && lock.openQr(row.id!, row.qr_path!, file, keys);
    return { texts, qr: qr && { state: qr.state, bytes: [...qr.bytes] } };
  }

  const makeKeys = (lock: Lock) => lock.parsePaymentKeys(`v1=${randomBytes(32).toString("base64")}`);

  beforeAll(async () => {
    sql = neon(devDatabaseAddress());
    await cleanUp(); // anything left by an earlier crashed run
  }, TIMEOUT);

  beforeEach(() => {
    ownIds = [];
    strayWrites = 0;
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
    expect(strayWrites, "writes to rows that aren't this test's own").toBe(0);
  });

  afterAll(async () => {
    if (!sql) return;
    await cleanUp();
    expect(await sql`SELECT id FROM "user" WHERE starts_with(id, ${ID_PREFIX})`).toEqual([]);
    expect(await sql`SELECT id FROM payment_account WHERE starts_with(user_id, ${ID_PREFIX})`).toEqual([]);
  }, TIMEOUT);

  // One account the key already opens (the script refuses without one) and one that is all plain.
  async function seedPair(name: string, lock: Lock, keys: Keys) {
    const store = memoryStore();
    const user = await addPerson(name);
    const picture = makePicture();
    const lockedId = idOf(user, "locked");
    const lockedPath = store.add(`qr/${name}-locked.bin`, lock.lockQr(lockedId, picture, keys));
    await addAccount(user, "locked", lock.lockAccountText(lockedId, bank, keys), lockedPath);
    const plainPath = store.add(`qr/${name}-plain.jpg`, picture);
    const plainId = await addAccount(user, "plain", bank, plainPath);
    return { store, user, picture, lockedId, plainId, plainPath };
  }

  it("locks what is plain and nothing else, and changes nothing the second time", async () => {
    const lock = await load();
    const keys = makeKeys(lock);
    const { store, user, picture, lockedId, plainId, plainPath } = await seedPair("twice", lock, keys);
    const noQrId = await addAccount(user, "no-qr", wallet, null);
    const lockedQrId = idOf(user, "locked-qr");
    const lockedQrPath = store.add("qr/twice-locked-qr.bin", lock.lockQr(lockedQrId, picture, keys));
    await addAccount(user, "locked-qr", bank, lockedQrPath);
    const missingId = idOf(user, "missing-qr");
    await addAccount(user, "missing-qr", lock.lockAccountText(missingId, bank, keys), "qr/twice-gone.bin");
    // Saved by the app without changing its older picture.
    const plainQrId = idOf(user, "plain-qr");
    const plainQrPath = store.add("qr/twice-plain-qr.jpg", picture);
    await addAccount(user, "plain-qr", lock.lockAccountText(plainQrId, bank, keys), plainQrPath);
    // Someone put a plain number between locked texts. Locking it would make it look right.
    const mixedId = idOf(user, "mixed");
    await addAccount(user, "mixed", { ...lock.lockAccountText(mixedId, bank, keys), number: "09998887777" }, null);
    const neighbour = await addPerson("neighbour");
    await addAccount(neighbour, "plain", wallet, null);

    const before = await rowsOf(user);
    const neighbourBefore = await rowsOf(neighbour);
    const filesBefore = store.contents();
    const run = (apply: boolean) =>
      lock.lockPaymentDetails({ sql: watched(), store, keys, apply, userPrefix: user });

    await run(false); // counts only
    expect(await rowsOf(user)).toEqual(before);
    expect(store.contents()).toEqual(filesBefore);

    await run(true);
    const after = await rowsOf(user);
    const locked = (texts: typeof bank | typeof wallet, qr: Uint8Array | null) => ({
      texts: { state: "locked", ...texts },
      qr: qr && { state: "locked", bytes: [...qr] },
    });
    expect(await opened(lock, keys, after[plainId]!, store)).toEqual(locked(bank, picture));
    expect(await opened(lock, keys, after[noQrId]!, store)).toEqual(locked(wallet, null));
    expect(await opened(lock, keys, after[lockedQrId]!, store)).toEqual(locked(bank, picture));
    expect(after[lockedQrId]!.qr_path).toBe(lockedQrPath);
    expect(after[lockedId]).toEqual(before[lockedId]);
    expect(after[missingId]).toEqual(before[missingId]);
    expect(store.files.has(plainPath)).toBe(false); // the plain picture is gone
    const texts = ({ bank_name, account_name, account_number }: Row) => [bank_name, account_name, account_number];
    expect(await opened(lock, keys, after[plainQrId]!, store)).toEqual(locked(bank, picture));
    expect(texts(after[plainQrId]!)).toEqual(texts(before[plainQrId]!));
    expect(store.files.has(plainQrPath)).toBe(false);
    expect(after[mixedId]).toEqual(before[mixedId]);
    expect(store.files.size).toBe(4);

    // No other column moved, updated_at included.
    const others = (rows: Record<string, Row>) =>
      Object.fromEntries(
        Object.entries(rows).map(([id, row]) => [
          id,
          Object.fromEntries(Object.entries(row).filter(([column]) => !(FIELDS as readonly string[]).includes(column))),
        ]),
      );
    expect(others(after)).toEqual(others(before));

    const filesAfter = store.contents();
    await run(true);
    expect(await rowsOf(user)).toEqual(after);
    expect(store.contents()).toEqual(filesAfter);
    expect(await rowsOf(neighbour)).toEqual(neighbourBefore); // outside userPrefix
  }, TIMEOUT);

  type Failure = (store: ReturnType<typeof memoryStore>, hit: () => void) => Parameters<typeof watched>[0] | void;
  const failures: [string, Failure][] = [
    [
      "the upload fails",
      (store, hit) => {
        store.put = async () => {
          hit();
          throw new Error("upload failed");
        };
      },
    ],
    [
      "the uploaded copy is damaged",
      (store, hit) => {
        const put = store.put;
        store.put = async (bytes) => {
          hit();
          return put(bytes.slice(0, -1));
        };
      },
    ],
    [
      "the update fails",
      (_store, hit) => async () => {
        hit();
        throw new Error("update failed");
      },
    ],
    [
      "the update is saved but its answer is lost",
      (_store, hit) => async (write) => {
        await write();
        hit();
        throw new Error("connection lost");
      },
    ],
    [
      "deleting the old file fails",
      (store, hit) => {
        store.remove = async () => {
          hit();
          throw new Error("delete failed");
        };
      },
    ],
  ];

  it.each(failures)("loses nothing when %s, and finishes on the next run", async (name, fail) => {
    const lock = await load();
    const keys = makeKeys(lock);
    const { store, user, picture, lockedId, plainId } = await seedPair(`fail-${failures.findIndex(([n]) => n === name)}`, lock, keys);
    const working = { put: store.put, remove: store.remove };
    let hits = 0;
    const onWrite = fail(store, () => {
      hits += 1;
    });
    const run = (sqlForRun: Sql) =>
      lock.lockPaymentDetails({ sql: sqlForRun, store, keys, apply: true, userPrefix: user });

    await Promise.resolve(run(watched(onWrite ?? undefined))).catch(() => {}); // it may report the failure either way
    expect(hits).toBeGreaterThan(0);
    const readable = { texts: bank, qr: { bytes: [...picture] } };
    const partway = await rowsOf(user);
    expect(await opened(lock, keys, partway[lockedId]!, store)).toMatchObject(readable);
    expect(await opened(lock, keys, partway[plainId]!, store)).toMatchObject(readable);

    Object.assign(store, working);
    await run(watched());
    const locked = { texts: { state: "locked", ...bank }, qr: { state: "locked", bytes: [...picture] } };
    expect(await opened(lock, keys, (await rowsOf(user))[plainId]!, store)).toEqual(locked);
  }, TIMEOUT);

  it("keeps what a person saves while the script is working on their account", async () => {
    const lock = await load();
    const keys = makeKeys(lock);
    const { store, user, plainId } = await seedPair("meanwhile", lock, keys);
    const newPicture = makePicture();
    const newPath = store.add("qr/meanwhile-new.bin", lock.lockQr(plainId, newPicture, keys));
    const typed = { ...bank, number: "998877665544" };
    const saved = lock.lockAccountText(plainId, typed, keys);

    await Promise.resolve(
      lock.lockPaymentDetails({
        sql: watched(async (write) => {
          await sql`UPDATE payment_account SET bank_name = ${saved.bankName}, account_name = ${saved.accountName},
            account_number = ${saved.number}, qr_path = ${newPath} WHERE id = ${plainId}`;
          return write();
        }),
        store,
        keys,
        apply: true,
        userPrefix: user,
      }),
    ).catch(() => {});
    expect(await opened(lock, keys, (await rowsOf(user))[plainId]!, store)).toEqual({
      texts: { state: "locked", ...typed },
      qr: { state: "locked", bytes: [...newPicture] },
    });
  }, TIMEOUT);

  describe("refusing to write", () => {
    it.each([
      ["its key is not the one that locked them", "wrong-key"],
      ["nothing is locked yet, so the key is unproven", "unproven"],
      ["one locked account can't be opened", "damaged"],
    ])("changes nothing when %s", async (_name, scene) => {
      const lock = await load();
      const keys = makeKeys(lock);
      const { store, user, lockedId, plainId } = await seedPair(scene, lock, keys);
      const run = async (withKeys: Keys) => {
        await Promise.resolve(
          lock.lockPaymentDetails({ sql: watched(), store, keys: withKeys, apply: true, userPrefix: user }),
        ).catch(() => {});
      };
      const damagedId = idOf(user, "damaged");
      if (scene === "unproven") await sql`DELETE FROM payment_account WHERE id = ${lockedId}`;
      if (scene === "damaged") {
        await addAccount(user, "damaged", lock.lockAccountText("another-account", bank, keys), null);
      }

      const before = await rowsOf(user);
      const filesBefore = store.contents();
      await run(scene === "wrong-key" ? makeKeys(lock) : keys);
      expect(await rowsOf(user)).toEqual(before);
      expect(store.contents()).toEqual(filesBefore);

      // The same accounts do get locked once the reason is gone, so the refusal was real.
      if (scene === "unproven") await addAccount(user, "locked", lock.lockAccountText(lockedId, bank, keys), null);
      if (scene === "damaged") await sql`DELETE FROM payment_account WHERE id = ${damagedId}`;
      await run(keys);
      expect((await rowsOf(user))[plainId]!.account_number).toMatch(/^v1:/);
    }, TIMEOUT);
  });

  describe("after a new key is put first", () => {
    const makeTwoKeys = (lock: Lock) => {
      const [v1, v2] = ["v1", "v2"].map((name) => `${name}=${randomBytes(32).toString("base64")}`);
      return {
        old: lock.parsePaymentKeys(v1),
        fresh: lock.parsePaymentKeys(v2),
        both: lock.parsePaymentKeys(`${v2},${v1}`),
      };
    };

    // One account whose texts and picture are locked with the keys given for each.
    async function addLocked(
      user: string,
      name: string,
      lock: Lock,
      store: ReturnType<typeof memoryStore>,
      textKeys: Keys,
      qrKeys: Keys,
    ) {
      const id = idOf(user, name);
      const picture = makePicture();
      const path = store.add(`qr/${name}-${RUN}.bin`, lock.lockQr(id, picture, qrKeys));
      await addAccount(user, name, lock.lockAccountText(id, bank, textKeys), path);
      return { id, picture, path };
    }

    it("moves texts and pictures under the older key to the new one, and changes nothing the second time", async () => {
      const lock = await load();
      const { old, fresh, both } = makeTwoKeys(lock);
      const store = memoryStore();
      const user = await addPerson("new-key");
      const allNew = await addLocked(user, "all-new", lock, store, fresh, fresh);
      const allOld = await addLocked(user, "all-old", lock, store, old, old);
      const oldQr = await addLocked(user, "old-qr", lock, store, fresh, old);
      const oldTexts = await addLocked(user, "old-texts", lock, store, old, fresh);
      const before = await rowsOf(user);
      const run = () =>
        lock.lockPaymentDetails({ sql: watched(), store, keys: both, apply: true, userPrefix: user });

      await run();
      const after = await rowsOf(user);
      for (const { id, picture } of [allNew, allOld, oldQr, oldTexts]) {
        expect(await opened(lock, fresh, after[id]!, store), id).toEqual({
          texts: { state: "locked", ...bank },
          qr: { state: "locked", bytes: [...picture] },
        });
      }
      expect(after[allNew.id]).toEqual(before[allNew.id]);
      expect(after[oldTexts.id]!.qr_path).toBe(oldTexts.path);
      expect(store.files.has(allOld.path)).toBe(false);
      expect(store.files.has(oldQr.path)).toBe(false);
      expect(store.files.size).toBe(4);

      const filesAfter = store.contents();
      await run();
      expect(await rowsOf(user)).toEqual(after);
      expect(store.contents()).toEqual(filesAfter);
    }, TIMEOUT);

    it("changes nothing until something locked with the new key opens", async () => {
      const lock = await load();
      const { old, fresh, both } = makeTwoKeys(lock);
      const { store, user, lockedId, plainId } = await seedPair("new-key-unproven", lock, old);
      const run = () =>
        Promise.resolve(
          lock.lockPaymentDetails({ sql: watched(), store, keys: both, apply: true, userPrefix: user }),
        ).catch(() => {});

      const before = await rowsOf(user);
      const filesBefore = store.contents();
      await run();
      expect(await rowsOf(user)).toEqual(before);
      expect(store.contents()).toEqual(filesBefore);

      // One account saved with the new key is the proof, and the same accounts are then locked.
      const provenId = idOf(user, "proven");
      await addAccount(user, "proven", lock.lockAccountText(provenId, bank, fresh), null);
      await run();
      const after = await rowsOf(user);
      expect(after[lockedId]!.account_number).toMatch(/^v2:/);
      expect(after[plainId]!.account_number).toMatch(/^v2:/);
    }, TIMEOUT);
  });

  describe("deleting unused QR files", () => {
    const now = new Date("2027-01-01T12:00:00Z");
    const minutesAgo = (minutes: number) => new Date(now.getTime() - minutes * 60_000);

    it("deletes only files that no account uses and that are over an hour old", async () => {
      const { deleteUnusedQrFiles } = await load();
      const store = memoryStore();
      const user = await addPerson("unused");
      await addAccount(user, "used", wallet, store.add(`qr/${RUN}-used.bin`, makePicture(), minutesAgo(600)));
      const savingId = await addAccount(user, "saving", wallet, null);
      store.add(`qr/${RUN}-saving.bin`, makePicture(), minutesAgo(600));
      store.add(`qr/${RUN}-new.bin`, makePicture(), minutesAgo(59));
      store.add(`qr/${RUN}-old.jpg`, makePicture(), minutesAgo(61));
      const names = () => [...store.files.keys()].map((path) => path.slice(`qr/${RUN}-`.length)).sort();

      await deleteUnusedQrFiles({ sql: watched(), store, apply: false, now });
      expect(names()).toEqual(["new.bin", "old.jpg", "saving.bin", "used.bin"]);

      // An account starts using a file just after the files were listed.
      const list = store.list;
      store.list = async () => {
        const listed = await list();
        await sql`UPDATE payment_account SET qr_path = ${`qr/${RUN}-saving.bin`} WHERE id = ${savingId}`;
        return listed;
      };
      await deleteUnusedQrFiles({ sql: watched(), store, apply: true, now });
      expect(names()).toEqual(["new.bin", "saving.bin", "used.bin"]);
    }, TIMEOUT);

    it("deletes nothing from a store that holds none of the files accounts use", async () => {
      const { deleteUnusedQrFiles } = await load();
      const store = memoryStore();
      const user = await addPerson("wrong-store");
      const usedPath = `qr/${RUN}-elsewhere.bin`;
      await addAccount(user, "used", wallet, usedPath);
      store.add(`qr/${RUN}-old.jpg`, makePicture(), minutesAgo(600));
      const run = () =>
        Promise.resolve(deleteUnusedQrFiles({ sql: watched(), store, apply: true, now })).catch(() => {});
      await run();
      expect([...store.files.keys()]).toEqual([`qr/${RUN}-old.jpg`]);

      // With the account's file there it is the right store, and the unused one goes.
      store.add(usedPath, makePicture(), minutesAgo(600));
      await run();
      expect([...store.files.keys()]).toEqual([usedPath]);
    }, TIMEOUT);
  });
});
