// Draws the app's PNG icons from src/lib/icon-art.ts. Run by hand after the art changes:
//   node scripts/make-icons.mjs
// The PNGs are committed, so the build never runs this. sharp comes with Next.js.
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { iconBadge, iconTile } from "../src/lib/icon-art.ts";

const FULL = "0 0 1024 1024";
const tab = iconTile("tab", 1.3, 0.12 * 1024);
const rounded = 0.225 * 1024;

// [file, pixels, drawing, view box, opaque]
const ICONS = [
  ["src/app/icon1.png", 16, tab],
  ["src/app/icon2.png", 32, tab],
  ["src/app/apple-icon.png", 180, iconTile("medium", 1.16, 0), FULL, true],
  ["public/icons/icon-192.png", 192, iconTile("medium", 1.16, rounded)],
  ["public/icons/icon-512.png", 512, iconTile("large", 1.16, rounded)],
  ["public/icons/icon-maskable-512.png", 512, iconTile("medium", 0.95, 0), FULL, true],
  ["public/icons/badge-96.png", 96, iconBadge(), "152 152 720 720"],
];

const root = new URL("../", import.meta.url);
mkdirSync(new URL("public/icons/", root), { recursive: true });

for (const [file, pixels, drawing, viewBox = FULL, opaque = false] of ICONS) {
  // Rendered large, then scaled down, so small sizes have smooth edges. Two separate steps:
  // chained, sharp draws the SVG straight at the final size, and the background shows
  // through where two map panels meet.
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" width="2048" height="2048">${drawing}</svg>`;
  const large = await sharp(Buffer.from(svg)).png().toBuffer();
  const image = sharp(large).resize(pixels, pixels);
  if (opaque) image.removeAlpha();
  await image.png().toFile(fileURLToPath(new URL(file, root)));
}
