// A short label such as "Android, Chrome", made only from the words below. Nothing of the browser's
// own description, which can name the exact phone, is ever passed on.

// The first match wins. An iPhone says "like Mac OS X" and an Android phone says "Linux".
const DEVICES: [string, RegExp][] = [
  ["iPhone", /iPhone/],
  ["iPad", /iPad/],
  ["Android", /Android/],
  ["Windows", /Windows/],
  ["Mac", /Macintosh/],
  ["ChromeOS", /CrOS/],
  ["Linux", /Linux/],
];

// Most browsers also call themselves Chrome or Safari, so those two come last.
const BROWSERS: [string, RegExp][] = [
  ["Instagram", /Instagram/],
  ["Facebook", /FBAN|FBAV|FB_IAB/],
  ["Edge", /Edg(A|iOS)?\//],
  ["Samsung Internet", /SamsungBrowser\//],
  ["Opera", /OPR\/|OPiOS\//],
  ["Firefox", /Firefox\/|FxiOS\//],
  ["Chrome", /Chrome\/|CriOS\//],
  ["Safari", /Safari\//],
];

export function deviceLabel(userAgent: string | null): string | null {
  const known = [DEVICES, BROWSERS].flatMap((list) => {
    const match = list.find(([, pattern]) => pattern.test(userAgent ?? ""));
    return match ? [match[0]] : [];
  });
  return known.join(", ") || null;
}
