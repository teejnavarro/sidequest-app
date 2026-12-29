import { createCipheriv, randomBytes } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Every key here is made up on the spot. Never write a key into this file: the repository is public.

vi.mock("server-only", () => ({}));

const ID = "account-1";
const typed = { bankName: "Security Bank", accountName: "Maya Cruz", number: "001234567890" };
const wallet = { bankName: null, accountName: "Maya Cruz", number: "09171234567" };
const jpeg = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 5, 6, 7, 8]);

const makeKey = () => randomBytes(32);
const setting = (name: string, key: Buffer) => `${name}=${key.toString("base64")}`;

// A fresh copy each time, so no test sees keys that an earlier one made the module remember.
async function loadLock() {
  vi.resetModules();
  try {
    return await import("./payment-lock");
  } catch (error) {
    return expect.fail(`src/lib/payment-lock.ts can't be loaded: ${error}`);
  }
}

// The stored format, written out here a second time on purpose: values saved today must still
// open after any later change to the module.
function sealByHand(key: Buffer, field: string, plain: Uint8Array | string) {
  const nonce = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, nonce, { authTagLength: 16 });
  cipher.setAAD(Buffer.from(JSON.stringify(["payment_account", ID, field])));
  const data = Buffer.concat([cipher.update(plain), cipher.final()]);
  return { nonce, tag: cipher.getAuthTag(), data };
}
function textByHand(key: Buffer, field: string, plain: string) {
  const { nonce, tag, data } = sealByHand(key, field, plain);
  return ["v1", ...[nonce, tag, data].map((part) => part.toString("base64url"))].join(":");
}

let logged: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  vi.stubEnv("PAYMENT_KEYS", setting("v1", makeKey()));
  logged = vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  logged.mockRestore();
  vi.unstubAllEnvs();
});

describe("locking texts", () => {
  it("hides what was typed, never gives the same result twice, and opens to the same details", async () => {
    const lock = await loadLock();
    const first = lock.lockAccountText(ID, typed);
    const second = lock.lockAccountText(ID, typed);
    for (const field of ["bankName", "accountName", "number"] as const) {
      expect(first[field]).toMatch(/^v1:[\w-]+:[\w-]+:[\w-]+$/);
      expect(first[field]).not.toContain(typed[field]);
      expect(first[field]).not.toBe(second[field]);
    }
    expect(lock.openAccountText(ID, first)).toEqual({ state: "locked", ...typed });

    const noBank = lock.lockAccountText(ID, wallet);
    expect(noBank.bankName).toBeNull();
    expect(lock.openAccountText(ID, noBank)).toEqual({ state: "locked", ...wallet });
  });

  it("opens values that were stored in the agreed format", async () => {
    const key = makeKey();
    vi.stubEnv("PAYMENT_KEYS", setting("v1", key));
    const lock = await loadLock();
    const stored = {
      bankName: textByHand(key, "bank_name", typed.bankName),
      accountName: textByHand(key, "account_name", typed.accountName),
      number: textByHand(key, "account_number", typed.number),
    };
    expect(lock.openAccountText(ID, stored)).toEqual({ state: "locked", ...typed });

    const { nonce, tag, data } = sealByHand(key, "qr", jpeg);
    const file = new Uint8Array(Buffer.concat([Buffer.from("v1:"), nonce, tag, data]));
    const opened = lock.openQr(ID, "qr/a.bin", file);
    expect(opened?.state).toBe("locked");
    expect([...opened!.bytes]).toEqual([...jpeg]);
  });

  it("refuses details that were moved, changed, cut short or half replaced, and logs none of them", async () => {
    const lock = await loadLock();
    const stored = lock.lockAccountText(ID, typed);
    const parts = stored.number.split(":");
    const withPart = (index: number, value: string) => ({
      ...stored,
      number: parts.map((part, i) => (i === index ? value : part)).join(":"),
    });
    const changed = (part: string) => (part[0] === "A" ? "B" : "A") + part.slice(1);
    // The last character of a 16-byte tag has bits that decoding ignores.
    const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
    const sameBytes = (part: string) => part.slice(0, -1) + letters[letters.indexOf(part.at(-1)!) ^ 1];

    expect(lock.openAccountText(ID, stored)).not.toBeNull();
    expect({
      "another account": lock.openAccountText("account-2", stored),
      "two fields swapped": lock.openAccountText(ID, { ...stored, bankName: stored.accountName, accountName: stored.bankName! }),
      "unknown key name": lock.openAccountText(ID, withPart(0, "v9")),
      "changed nonce": lock.openAccountText(ID, withPart(1, changed(parts[1]!))),
      "changed tag": lock.openAccountText(ID, withPart(2, changed(parts[2]!))),
      "tag spelled another way": lock.openAccountText(ID, withPart(2, sameBytes(parts[2]!))),
      "shortened tag": lock.openAccountText(ID, withPart(2, Buffer.from(parts[2]!, "base64url").subarray(0, 4).toString("base64url"))),
      "changed data": lock.openAccountText(ID, withPart(3, changed(parts[3]!))),
      "plain name beside a locked number": lock.openAccountText(ID, { ...stored, accountName: "Someone Else" }),
      "plain number beside locked names": lock.openAccountText(ID, { ...stored, number: "09998887777" }),
    }).toEqual({
      "another account": null,
      "two fields swapped": null,
      "unknown key name": null,
      "changed nonce": null,
      "changed tag": null,
      "tag spelled another way": null,
      "shortened tag": null,
      "changed data": null,
      "plain name beside a locked number": null,
      "plain number beside locked names": null,
    });
    const codes = logged.mock.calls.map((call: unknown[]) => call.join(" "));
    expect(new Set(codes)).toEqual(new Set(["payment-unlock-failed"]));
  });

  it("refuses details locked with a key it doesn't have", async () => {
    const stored = (await loadLock()).lockAccountText(ID, typed);
    vi.stubEnv("PAYMENT_KEYS", setting("v1", makeKey()));
    expect((await loadLock()).openAccountText(ID, stored)).toBeNull();
  });

  it("reads older unlocked details with no key set, but not a number that isn't digits", async () => {
    vi.stubEnv("PAYMENT_KEYS", "");
    const lock = await loadLock();
    expect(lock.openAccountText(ID, typed)).toEqual({ state: "plain", ...typed });
    expect(lock.openAccountText(ID, wallet)).toEqual({ state: "plain", ...wallet });
    expect(lock.openAccountText(ID, { ...typed, number: "0012x4567890" })).toBeNull();
  });
});

describe("locking a QR picture", () => {
  it("hides the picture and opens to the same bytes", async () => {
    const lock = await loadLock();
    const file = lock.lockQr(ID, jpeg);
    expect(Buffer.from(file).subarray(0, 3).toString()).toBe("v1:");
    expect(Buffer.from(file).includes(Buffer.from(jpeg))).toBe(false);
    const opened = lock.openQr(ID, "qr/a.bin", file);
    expect(opened?.state).toBe("locked");
    expect([...opened!.bytes]).toEqual([...jpeg]);
  });

  it("refuses a picture that was moved, changed, or put over a locked one", async () => {
    const lock = await loadLock();
    const file = lock.lockQr(ID, jpeg);
    const changed = Uint8Array.from(file);
    changed[changed.length - 1]! ^= 1;
    const otherKey = Uint8Array.from(file);
    otherKey[1] = "9".charCodeAt(0);
    expect(lock.openQr(ID, "qr/a.bin", file)).not.toBeNull();
    expect({
      "another account": lock.openQr("account-2", "qr/a.bin", file),
      changed: lock.openQr(ID, "qr/a.bin", changed),
      "unknown key name": lock.openQr(ID, "qr/a.bin", otherKey),
      "plain picture over a locked file": lock.openQr(ID, "qr/a.bin", jpeg),
      "not a picture at an older name": lock.openQr(ID, "qr/a.jpg", Uint8Array.from([0x89, 0x50, 0x4e, 0x47])),
    }).toEqual({
      "another account": null,
      changed: null,
      "unknown key name": null,
      "plain picture over a locked file": null,
      "not a picture at an older name": null,
    });
  });

  it("reads an older plain picture with no key set", async () => {
    vi.stubEnv("PAYMENT_KEYS", "");
    const opened = (await loadLock()).openQr(ID, "qr/a.jpg", jpeg);
    expect(opened?.state).toBe("plain");
    expect([...opened!.bytes]).toEqual([...jpeg]);
  });
});

describe("the key setting", () => {
  it("locks with the first key and opens with any of them", async () => {
    const [older, newer] = [makeKey(), makeKey()];
    vi.stubEnv("PAYMENT_KEYS", setting("v1", older));
    const stored = (await loadLock()).lockAccountText(ID, typed);
    vi.stubEnv("PAYMENT_KEYS", `${setting("v2", newer)},${setting("v1", older)}`);
    const lock = await loadLock();
    expect(lock.openAccountText(ID, stored)).toEqual({ state: "locked", ...typed });
    expect(lock.lockAccountText(ID, typed).number).toMatch(/^v2:/);
  });

  it.each([
    ["missing", () => ""],
    ["too short", () => `v1=${randomBytes(16).toString("base64")}`],
    ["badly named", () => setting("first", makeKey())],
    ["given twice", () => `${setting("v1", makeKey())},${setting("v1", makeKey())}`],
    ["good, followed by a bad one", () => `${setting("v1", makeKey())},v2=abc`],
  ])("locks nothing when the key is %s, and doesn't repeat it in the error", async (_name, bad) => {
    const value = bad();
    vi.stubEnv("PAYMENT_KEYS", value);
    const lock = await loadLock();
    const errorOf = (run: () => unknown) => {
      try {
        run();
      } catch (error) {
        return String(error);
      }
      return "no error";
    };
    const errors = [
      errorOf(() => lock.lockAccountText(ID, typed)),
      errorOf(() => lock.lockQr(ID, jpeg)),
      errorOf(() => lock.parsePaymentKeys(value)),
    ];
    expect(errors).not.toContain("no error");
    const secrets = value.split(",").map((entry) => entry.slice(entry.indexOf("=") + 1)).filter(Boolean);
    for (const secret of [...secrets, typed.accountName, typed.number]) {
      expect(errors.join() + JSON.stringify(logged.mock.calls)).not.toContain(secret);
    }
    expect(logged.mock.calls.flat()).toContain("payment-keys-unusable");
  });
});
