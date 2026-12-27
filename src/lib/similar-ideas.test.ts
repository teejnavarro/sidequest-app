import { beforeAll, describe, expect, it } from "vitest";
import type { IdeaName } from "./similar-ideas";

// A trip's ideas, newest first, the order the page hands them over in.
const TRIP = [
  "Chợ Bến Thành",
  "Bến Thành night market",
  "Bánh mì Huỳnh Hoa",
  "Củ Chi tunnels",
  "Bưu điện Sài Gòn",
  "Bến Thành food street",
  "Rooftop in Bến Thành",
  "Phở Hòa",
  "🥖🥖🥖",
].map((name, index): IdeaName => ({ id: `idea-${index}`, name, type: "food", addedBy: "Ana", day: null }));

const idea = (name: string) => TRIP.find((item) => item.name === name);

describe("similarIdeas", () => {
  let rule: typeof import("./similar-ideas") | null;

  beforeAll(async () => {
    rule = await import("./similar-ideas").catch(() => null);
  });

  const find = (typed: string) => rule?.similarIdeas(typed, TRIP);

  it("finds a place typed without its accents, at most three, ties in the given order, and counts the rest", () => {
    expect(find("ben thanh")).toEqual({
      top: [idea("Chợ Bến Thành"), idea("Bến Thành night market"), idea("Bến Thành food street")],
      more: 1,
    });
  });

  it("finds a misspelled place and puts the best match first", () => {
    expect(find("Ben Tanh market")).toEqual({
      top: [idea("Bến Thành night market"), idea("Chợ Bến Thành"), idea("Bến Thành food street")],
      more: 1,
    });
  });

  it("finds a long word with two letters wrong", () => {
    expect(find("tunells")).toEqual({ top: [idea("Củ Chi tunnels")], more: 0 });
  });

  it("finds a place while its last word is only half typed", () => {
    expect(find("ben tha")).toEqual({
      top: [idea("Chợ Bến Thành"), idea("Bến Thành night market"), idea("Bến Thành food street")],
      more: 1,
    });
  });

  it("finds a place by one short word, ignoring capitals, and not a different short word", () => {
    expect(find("PHO")).toEqual({ top: [idea("Phở Hòa")], more: 0 });
  });

  it.each([
    ["a place the trip doesn't have", "Landmark 81"],
    ["a name that shares only one of its two words", "Ben Nghe"],
    ["a word typed twice that the trip's names have once", "ben ben"],
    ["no letters or digits", "..."],
    ["fewer than three characters, spaces around them not counted", " be "],
  ])("finds nothing for %s", (_reason, typed) => {
    expect(find(typed)).toEqual({ top: [], more: 0 });
  });
});
