import { describe, expect, it } from "vitest";
import { matchesSearch } from "./search-text";

describe("matchesSearch", () => {
  it("ignores accents and capitals, both ways", () => {
    expect(matchesSearch("Chợ Bến Thành", "ben thanh")).toBe(true);
    expect(matchesSearch("Phở", "PHO")).toBe(true);
    expect(matchesSearch("Pho", "phở")).toBe(true);
    expect(matchesSearch("Bưu điện Đà Lạt", "dien da lat")).toBe(true);
  });

  it("needs every word, in any order", () => {
    expect(matchesSearch("Night market in District 1", "market night")).toBe(true);
    expect(matchesSearch("Night market in District 1", "market museum")).toBe(false);
  });

  it("finds everything when nothing is typed", () => {
    expect(matchesSearch("Anything", "")).toBe(true);
    expect(matchesSearch("Anything", "  ")).toBe(true);
  });
});
