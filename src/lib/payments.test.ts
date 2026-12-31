import { randomBytes } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { lockAccountText } from "./payment-lock";
import { listMyPaymentAccounts } from "./payments";

// The real query builder with a stand-in for the database, as in costs.test.ts, for rows the
// real table refuses to store. payments.dev-db.test.ts covers everything it accepts.
// The key is made up on the spot. Never write a key into this file: the repository is public.
const fake = vi.hoisted(() => ({ rows: [] as unknown[][] }));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/db", async () => {
  const { drizzle } = await import("drizzle-orm/neon-http");
  const client = async () => ({ rows: fake.rows, fields: [], rowCount: fake.rows.length });
  return { db: drizzle(client as never) };
});

// A stored row without a QR, in the order the readers ask for the columns.
function lockedRow(id: string, kind: string, bankName: string | null) {
  const text = lockAccountText(id, { bankName, accountName: "Mika Reyes", number: "001234567890" });
  return [id, kind, text.bankName, text.accountName, text.number, null];
}

let logged: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  vi.stubEnv("PAYMENT_KEYS", `v1=${randomBytes(32).toString("base64")}`);
  logged = vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  logged.mockRestore();
  vi.unstubAllEnvs();
});

describe("a locked account without a bank name", () => {
  it("can't be shown when it is a bank account, and the one beside it still shows", async () => {
    fake.rows = [lockedRow("whole", "bank", "Security Bank"), lockedRow("emptied", "bank", null)];
    await expect(listMyPaymentAccounts("u1")).resolves.toStrictEqual([
      { id: "whole", kind: "bank", bankName: "Security Bank", accountName: "Mika Reyes", number: "001234567890", hasQr: false },
      { id: "emptied", kind: "bank", unreadable: true },
    ]);
    expect(logged.mock.calls).toEqual([["payment-unlock-failed"]]);
  });

  it.each(["gcash", "maya"])("shows when it is a %s account, which never has one", async (kind) => {
    fake.rows = [lockedRow("wallet", kind, null)];
    await expect(listMyPaymentAccounts("u1")).resolves.toStrictEqual([
      { id: "wallet", kind, bankName: null, accountName: "Mika Reyes", number: "001234567890", hasQr: false },
    ]);
  });
});
