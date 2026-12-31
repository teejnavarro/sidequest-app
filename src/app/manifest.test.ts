import { existsSync, readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";

// Phones read these files when someone adds Sidequest to their home screen. A missing
// or wrongly sized icon shows no error: the phone just draws a blank or blurry one.

const PNG_SIGNATURE = "89504e470d0a1a0a";

// The real pixel size, from the file's own header. Null when there is no PNG there.
function pngSize(path: string): string | null {
  if (!existsSync(path)) return null;
  const file = readFileSync(path);
  if (file.toString("hex", 0, 8) !== PNG_SIGNATURE) return null;
  return `${file.readUInt32BE(16)}x${file.readUInt32BE(20)}`;
}

describe("icons for a phone's home screen", () => {
  let route: typeof import("./manifest") | null;

  beforeAll(async () => {
    route = await import("./manifest").catch(() => null);
  });

  it("lists a 192, a 512 and a separate maskable 512 icon, each a PNG of the size it claims", () => {
    const icons = route?.default().icons?.map(({ src, sizes, type, purpose }) => ({
      src,
      sizes,
      type,
      purpose,
      realSize: pngSize(`public${src}`),
    }));

    expect(icons).toEqual([
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any", realSize: "192x192" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any", realSize: "512x512" },
      {
        src: "/icons/icon-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
        realSize: "512x512",
      },
    ]);
  });

  it("has a 180px Apple icon for iPhones", () => {
    expect(pngSize("src/app/apple-icon.png")).toBe("180x180");
  });
});
