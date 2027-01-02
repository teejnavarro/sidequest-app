import { expect, it } from "vitest";

// The label is all that is kept of the browser's own description, which can name the exact phone.

async function labelOf(userAgent: string | null) {
  let labels;
  try {
    labels = await import("./device-label");
  } catch (error) {
    return expect.fail(`src/lib/device-label.ts can't be used: ${error}`);
  }
  return labels.deviceLabel(userAgent);
}

const WEBKIT = "AppleWebKit/537.36 (KHTML, like Gecko)";
const CHROME = "Chrome/143.0.0.0";
const ANDROID = `Mozilla/5.0 (Linux; Android 15; SM-S918B) ${WEBKIT}`;
const WINDOWS = `Mozilla/5.0 (Windows NT 10.0; Win64; x64) ${WEBKIT} ${CHROME} Safari/537.36`;
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)";
const IPAD = "Mozilla/5.0 (iPad; CPU OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)";

it.each([
  ["Android, Chrome", `${ANDROID} ${CHROME} Mobile Safari/537.36`],
  ["Android, Samsung Internet", `${ANDROID} SamsungBrowser/29.0 ${CHROME} Mobile Safari/537.36`],
  ["Android, Edge", `${ANDROID} ${CHROME} Mobile Safari/537.36 EdgA/143.0.0.0`],
  ["Android, Opera", `${ANDROID} ${CHROME} Mobile Safari/537.36 OPR/92.0.0.0`],
  ["Android, Firefox", "Mozilla/5.0 (Android 15; Mobile; rv:145.0) Gecko/145.0 Firefox/145.0"],
  ["Android, Facebook", `${ANDROID} Version/4.0 ${CHROME} Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/540.0.0.1;]`],
  ["Android, Instagram", `${ANDROID} Version/4.0 ${CHROME} Mobile Safari/537.36 Instagram 400.0.0.1 Android`],
  ["iPhone, Safari", `${IPHONE} Version/18.5 Mobile/15E148 Safari/604.1`],
  ["iPhone, Chrome", `${IPHONE} CriOS/143.0.7000.1 Mobile/15E148 Safari/604.1`],
  ["iPhone, Firefox", `${IPHONE} FxiOS/145.0 Mobile/15E148 Safari/605.1.15`],
  ["iPhone, Edge", `${IPHONE} Version/18.0 EdgiOS/143.0.0.0 Mobile/15E148 Safari/604.1`],
  ["iPhone, Facebook", `${IPHONE} Mobile/15E148 [FBAN/FBIOS;FBAV/540.0.0.1;FBDV/iPhone16,2]`],
  ["iPad, Chrome", `${IPAD} CriOS/143.0.7000.1 Mobile/15E148 Safari/604.1`],
  ["Windows, Chrome", WINDOWS],
  ["Windows, Edge", `${WINDOWS} Edg/143.0.0.0`],
  ["Windows, Firefox", "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:145.0) Gecko/20100101 Firefox/145.0"],
  [
    "Mac, Safari",
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15",
  ],
  ["ChromeOS, Chrome", `Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) ${WEBKIT} ${CHROME} Safari/537.36`],
  ["Linux, Chrome", `Mozilla/5.0 (X11; Linux x86_64) ${WEBKIT} ${CHROME} Safari/537.36`],
])("says %s", async (label, userAgent) => {
  expect(await labelOf(userAgent)).toBe(label);
});

it("gives only what it knows, and never the browser's own text", async () => {
  expect(await labelOf("Mozilla/5.0 (Linux; Android 15; Mayas-Phone) SomethingNew/1.0")).toBe("Android");
  expect(await labelOf("Mayas-Reader/8.4")).toBeNull();
  expect(await labelOf("")).toBeNull();
  expect(await labelOf(null)).toBeNull();
});
