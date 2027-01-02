import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { setKindAction } from "./actions";

// Only the owner has the "New feedback" switch, so only the owner can change it. What a saved
// switch changes is covered by trip-mute.dev-db.test.ts.

const mocks = vi.hoisted(() => ({ getCurrentUser: vi.fn(), setNotifyKind: vi.fn() }));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/lib/current-user", () => ({ getCurrentUser: mocks.getCurrentUser }));
vi.mock("@/lib/notify-settings", () => ({ setNotifyKind: mocks.setNotifyKind }));
vi.mock("@/lib/trips", () => ({ setTripMuted: vi.fn() }));

const signIn = (id: string) => mocks.getCurrentUser.mockResolvedValue({ id, name: "Maya", image: null });

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("OWNER_USER_ID", "owner-1");
});
afterEach(() => {
  vi.unstubAllEnvs();
});

it("changes the New feedback switch for the owner and nobody else", async () => {
  signIn("owner-1");
  expect(await setKindAction("feedback", false)).toEqual({ ok: true });
  expect(mocks.setNotifyKind.mock.calls.splice(0)).toEqual([["owner-1", "feedback", false]]);

  signIn("u1");
  expect(await setKindAction("feedback", false)).toEqual({ ok: false });
  expect(mocks.setNotifyKind).not.toHaveBeenCalled();
  // Everyone has the other feedback switch.
  expect(await setKindAction("replies", false)).toEqual({ ok: true });
  expect(mocks.setNotifyKind.mock.calls).toEqual([["u1", "replies", false]]);
});
