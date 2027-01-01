import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { eraseThen } from "./erase-then"; // not loaded inside a test: that takes real time, which a replaced clock misses

// Signing out and deleting the account go through eraseThen: the phone is emptied first, and a
// phone that can't be emptied never stops someone from signing out.

// What is true on the phone, as the action sees it.
function phone(erase: () => Promise<unknown>) {
  const state = { saved: true, syncing: true };
  return {
    state,
    options: {
      erase: async () => {
        await erase();
        state.saved = false;
      },
      pause: () => {
        state.syncing = false;
      },
      resume: () => {
        state.syncing = true;
      },
    },
  };
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("eraseThen", () => {
  it("runs the action once the phone is empty and syncing has stopped, then lets syncing go on", async () => {
    const { state, options } = phone(async () => {});
    const seen = await eraseThen(async () => ({ ...state }), options);
    expect(seen).toEqual({ saved: false, syncing: false });
    expect(state.syncing).toBe(true);
  });

  it("still runs the action when erasing fails", async () => {
    const { options } = phone(() => Promise.reject(new Error("storage is broken")));
    await expect(eraseThen(async () => "signed out", options)).resolves.toBe("signed out");
  });

  it("still runs the action after 2 seconds when erasing never ends", async () => {
    const { options } = phone(() => new Promise(() => {}));
    let signedOut = false;
    const done = eraseThen(async () => {
      signedOut = true;
    }, options);
    done.catch(() => {}); // reported by the await below
    await vi.advanceTimersByTimeAsync(1999);
    expect(signedOut).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await done;
    expect(signedOut).toBe(true);
  });

  it("passes on what the action throws, such as its redirect, and lets syncing go on", async () => {
    const { state, options } = phone(async () => {});
    const redirect = new Error("NEXT_REDIRECT");
    await expect(eraseThen(() => Promise.reject(redirect), options)).rejects.toBe(redirect);
    expect(state.syncing).toBe(true);
  });
});
