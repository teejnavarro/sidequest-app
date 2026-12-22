import { afterEach, describe, expect, it, vi } from "vitest";
import { mapEmbedUrl } from "./map-embed";
import { fullMapsLink } from "./short-map-link";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ cacheLife: vi.fn() }));
afterEach(() => vi.unstubAllGlobals());

const placeOn = (link: string) => {
  const src = mapEmbedUrl(link);
  return src && new URL(src).searchParams.get("q");
};

describe("mapEmbedUrl", () => {
  it.each([
    // The pin wins over the name and over the middle of the view.
    ["https://www.google.com/maps/place/Ben+Thanh/@10.7,106.6,17z/data=!3m1!4b1!8m2!3d10.7725!4d106.698!16s", "10.7725,106.698"],
    ["https://www.google.com/maps/place/Ch%E1%BB%A3+B%E1%BA%BFn+Th%C3%A0nh/", "Chợ Bến Thành"],
    ["https://www.google.com/maps/search/?api=1&query=Tourism%20Rd%2C%20Siargao", "Tourism Rd, Siargao"],
    ["https://maps.google.com/?q=cho+ben+thanh", "cho ben thanh"],
    ["https://google.com/maps/@-8.65,115.13,15z", "-8.65,115.13"],
  ])("finds the place in %s", (link, place) => {
    expect(placeOn(link)).toBe(place);
  });

  it.each([
    "https://example.com/maps/place/Cafe",
    "https://www.google.com/maps/dir/Manila/Baguio",
    "https://www.google.com/maps/place/%E0%A4%A/",
    "https://maps.app.goo.gl/abc",
    "not a link",
  ])("shows no map for %s", (link) => {
    expect(mapEmbedUrl(link)).toBeNull();
  });
});

describe("fullMapsLink", () => {
  it("reads where a short link leads without following it, and has no answer when Google can't be reached", async () => {
    const full = "https://www.google.com/maps/place/Cafe/";
    const ask = vi.fn(async () => new Response(null, { status: 302, headers: { location: full } }));
    vi.stubGlobal("fetch", ask);
    await expect(fullMapsLink("https://maps.app.goo.gl/abc")).resolves.toBe(full);
    expect(ask).toHaveBeenCalledWith("https://maps.app.goo.gl/abc", expect.objectContaining({ redirect: "manual" }));

    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    await expect(fullMapsLink("https://maps.app.goo.gl/abc")).resolves.toBeNull();
  });

  it("never asks any other site", async () => {
    const ask = vi.fn();
    vi.stubGlobal("fetch", ask);
    await expect(fullMapsLink("http://localhost/admin")).resolves.toBeNull();
    await expect(fullMapsLink("https://maps.app.goo.gl.evil.example/abc")).resolves.toBeNull();
    expect(ask).not.toHaveBeenCalled();
  });
});
