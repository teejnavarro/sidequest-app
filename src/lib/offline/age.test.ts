import { describe, expect, it } from "vitest";

// Friends' payment details are hidden once a phone has been out of touch for 7 days.

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const REACHED = Date.parse("2027-05-01T09:12:00Z");

async function expired(now: number, newestSeen = REACHED): Promise<boolean> {
  try {
    const { detailsExpired } = await import("./age");
    return detailsExpired({ now, reachedAt: REACHED, newestSeen });
  } catch (error) {
    return expect.fail(`src/lib/offline/age.ts can't be used: ${error}`);
  }
}

describe("detailsExpired", () => {
  it("is true from exactly 7 days after the last contact", async () => {
    expect(await expired(REACHED + 7 * DAY - 1)).toBe(false);
    expect(await expired(REACHED + 7 * DAY)).toBe(true);
  });

  it("stays true when the clock is turned back after the 7 days", async () => {
    expect(await expired(REACHED + DAY, REACHED + 7 * DAY)).toBe(true);
    expect(await expired(REACHED + DAY, REACHED + 2 * DAY)).toBe(false);
  });

  it("is true when the clock is more than an hour before the last contact", async () => {
    expect(await expired(REACHED - HOUR)).toBe(false);
    expect(await expired(REACHED - HOUR - 1)).toBe(true);
  });
});
