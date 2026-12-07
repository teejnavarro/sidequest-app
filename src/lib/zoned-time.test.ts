import { describe, expect, it } from "vitest";
import { wallClockToInstant } from "@/lib/zoned-time";

const at = (day: string, time: string, zone: string) => wallClockToInstant(day, time, zone).toISOString();

describe("wallClockToInstant (P4)", () => {
  it("reads a time on the zone's own clock", () => {
    expect(at("2027-05-08", "08:15", "Asia/Manila")).toBe("2027-05-08T00:15:00.000Z");
    expect(at("2027-05-08", "09:55", "Asia/Ho_Chi_Minh")).toBe("2027-05-08T02:55:00.000Z");
  });

  it("follows daylight saving time in Sydney, summer and winter", () => {
    expect(at("2027-01-10", "08:00", "Australia/Sydney")).toBe("2027-01-09T21:00:00.000Z"); // +11
    expect(at("2027-07-10", "08:00", "Australia/Sydney")).toBe("2027-07-09T22:00:00.000Z"); // +10
  });

  it("gets the hours right next to Sydney's clock changes", () => {
    // 01:00 on the night the clocks go forward (3 Oct 2027, 02:00) is still +10.
    expect(at("2027-10-03", "01:00", "Australia/Sydney")).toBe("2027-10-02T15:00:00.000Z");
    // 01:00 on the night the clocks go back (4 Apr 2027, 03:00) is still +11.
    expect(at("2027-04-04", "01:00", "Australia/Sydney")).toBe("2027-04-03T14:00:00.000Z");
  });
});
