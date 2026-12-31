import "server-only";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

// Locks payment details before they are stored, and opens them again: AES-256-GCM with a fresh
// nonce for every value, tied to its own account and field, so a changed or moved value does not
// open. The keys come from PAYMENT_KEYS ("v1=<base64 of 32 bytes>", comma separated): the first
// locks, all open. It is read only when a key is needed, so older unlocked values still open
// without one. Logs are fixed codes: never an id, a value, a path or an error's own text.
//
// scripts/lock-payment-details.mjs loads this file with plain Node: keep to node: imports, no
// "@/" paths, and only TypeScript that Node can strip.

export type PaymentKeys = { name: string; key: Buffer }[];
export type AccountText = { bankName: string | null; accountName: string; number: string };
type State = "locked" | "plain";
type Sealed = { nonce: Uint8Array; tag: Uint8Array; data: Uint8Array };

const CIPHER = "aes-256-gcm";
const NONCE = 12;
const TAG = 16;
const LOCKED = /^v\d+:/;

// Shaped like a locked value, also one whose key is unknown.
export const looksLocked = (value: string) => LOCKED.test(value);

export function parsePaymentKeys(setting: string | undefined): PaymentKeys {
  const keys: PaymentKeys = [];
  for (const entry of (setting ?? "").split(",")) {
    const match = /^(v\d+)=([A-Za-z0-9+/]{43}=)$/.exec(entry.trim()); // 43 and "=" is 32 bytes
    if (!match || keys.some((known) => known.name === match[1])) throw new Error("PAYMENT_KEYS is missing or unusable.");
    keys.push({ name: match[1]!, key: Buffer.from(match[2]!, "base64") });
  }
  return keys;
}

function settingKeys(): PaymentKeys {
  try {
    return parsePaymentKeys(process.env.PAYMENT_KEYS);
  } catch (error) {
    console.error("payment-keys-unusable");
    throw error;
  }
}

const boundTo = (accountId: string, field: string) => Buffer.from(JSON.stringify(["payment_account", accountId, field]));

function seal(accountId: string, field: string, plain: Uint8Array, keys: PaymentKeys) {
  const { name, key } = keys[0]!;
  const nonce = randomBytes(NONCE);
  const cipher = createCipheriv(CIPHER, key, nonce, { authTagLength: TAG });
  cipher.setAAD(boundTo(accountId, field));
  const data = Buffer.concat([cipher.update(plain), cipher.final()]);
  return { name, nonce, tag: cipher.getAuthTag(), data };
}

// Null when the key is unknown or unusable, or the value is not the one locked for this place.
function unseal(accountId: string, field: string, name: string, sealed: Sealed, keys?: PaymentKeys): Buffer | null {
  try {
    const found = (keys ?? settingKeys()).find((known) => known.name === name);
    if (!found || sealed.nonce.length !== NONCE || sealed.tag.length !== TAG) return null;
    const decipher = createDecipheriv(CIPHER, found.key, sealed.nonce, { authTagLength: TAG });
    decipher.setAAD(boundTo(accountId, field));
    decipher.setAuthTag(sealed.tag);
    return Buffer.concat([decipher.update(sealed.data), decipher.final()]);
  } catch {
    return null;
  }
}

function refused(): null {
  console.error("payment-unlock-failed");
  return null;
}

export function lockAccountText(accountId: string, text: AccountText, keys: PaymentKeys = settingKeys()): AccountText {
  const lock = (field: string, value: string) => {
    const { name, nonce, tag, data } = seal(accountId, field, Buffer.from(value), keys);
    return [name, ...[nonce, tag, data].map((part) => part.toString("base64url"))].join(":");
  };
  return {
    bankName: text.bankName === null ? null : lock("bank_name", text.bankName),
    accountName: lock("account_name", text.accountName),
    number: lock("account_number", text.number),
  };
}

function openText(accountId: string, field: string, value: string, keys?: PaymentKeys): string | null {
  const [name, ...parts] = value.split(":");
  if (parts.length !== 3) return null;
  const [nonce, tag, data] = parts.map((part) => Buffer.from(part, "base64url"));
  // Decoding ignores some characters and bits, so only the exact spelling counts.
  if ([nonce!, tag!, data!].some((bytes, i) => bytes.toString("base64url") !== parts[i])) return null;
  return unseal(accountId, field, name!, { nonce: nonce!, tag: tag!, data: data! }, keys)?.toString() ?? null;
}

// The three texts are written together, so they are judged together: all locked, or all plain
// with a number that is only digits. Anything mixed was changed by someone.
export function openAccountText(
  accountId: string,
  stored: AccountText,
  keys?: PaymentKeys,
): (AccountText & { state: State }) | null {
  const { bankName, accountName, number } = stored;
  if (!looksLocked(number)) {
    if (!/^\d+$/.test(number) || looksLocked(bankName ?? "") || looksLocked(accountName)) return refused();
    return { state: "plain", bankName, accountName, number };
  }
  const openedBank = bankName === null ? null : openText(accountId, "bank_name", bankName, keys);
  const openedName = openText(accountId, "account_name", accountName, keys);
  const openedNumber = openText(accountId, "account_number", number, keys);
  if ((bankName !== null && openedBank === null) || openedName === null || openedNumber === null) return refused();
  return { state: "locked", bankName: openedBank, accountName: openedName, number: openedNumber };
}

const isJpeg = (bytes: Uint8Array) => bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;

export function lockQr(accountId: string, bytes: Uint8Array, keys: PaymentKeys = settingKeys()): Uint8Array {
  const { name, nonce, tag, data } = seal(accountId, "qr", bytes, keys);
  return new Uint8Array(Buffer.concat([Buffer.from(`${name}:`), nonce, tag, data]));
}

// A ".bin" file was stored locked, so a plain picture there was put over it. Any other name may
// be an older plain picture.
export function openQr(
  accountId: string,
  path: string,
  bytes: Uint8Array,
  keys?: PaymentKeys,
): { state: State; bytes: Uint8Array<ArrayBuffer> } | null {
  if (!path.endsWith(".bin") && isJpeg(bytes)) return { state: "plain", bytes: new Uint8Array(bytes) };
  const header = /^(v\d+):/.exec(Buffer.from(bytes.subarray(0, 24)).toString("latin1"));
  if (!header) return refused();
  const rest = bytes.subarray(header[0].length);
  const sealed = { nonce: rest.subarray(0, NONCE), tag: rest.subarray(NONCE, NONCE + TAG), data: rest.subarray(NONCE + TAG) };
  const picture = unseal(accountId, "qr", header[1]!, sealed, keys);
  return picture && isJpeg(picture) ? { state: "locked", bytes: new Uint8Array(picture) } : refused();
}
