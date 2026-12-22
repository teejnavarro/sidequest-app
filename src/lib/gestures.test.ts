import { describe, expect, it } from "vitest";
import { dropDayAt, sheetCloses, swipeStaysOpen } from "./gestures";

describe("swipeStaysOpen", () => {
  it("goes to the nearer end when the finger lifts slowly", () => {
    expect(swipeStaysOpen(-100, 0, 152)).toBe(true);
    expect(swipeStaysOpen(-40, 0, 152)).toBe(false);
  });

  it("follows a quick flick instead", () => {
    expect(swipeStaysOpen(-30, -0.9, 152)).toBe(true);
    expect(swipeStaysOpen(-140, 0.9, 152)).toBe(false);
  });
});

describe("sheetCloses", () => {
  it("closes on a long pull or a downward flick, not on a nudge or a tap", () => {
    expect(sheetCloses(160, 0)).toBe(true);
    expect(sheetCloses(40, 1)).toBe(true);
    expect(sheetCloses(40, 0.1)).toBe(false);
    expect(sheetCloses(2, 2)).toBe(false);
  });
});

describe("dropDayAt", () => {
  const cards = [
    { day: "2027-05-08", top: 0, bottom: 100 },
    { day: "2027-05-09", top: 116, bottom: 200 },
  ];

  it("gives the day under the finger, but never the item's own day or a gap", () => {
    expect(dropDayAt(150, cards, "2027-05-08")).toBe("2027-05-09");
    expect(dropDayAt(50, cards, "2027-05-08")).toBeNull();
    expect(dropDayAt(108, cards, "2027-05-08")).toBeNull();
  });
});
