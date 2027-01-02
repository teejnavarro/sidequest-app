import { linkLabel } from "@/lib/idea-options";

const isMapsLink = (url: string) => linkLabel(url) === "Open in Google Maps";

// The short links the Google Maps app shares. They don't say which place they mean until
// Google is asked (lib/short-map-link.ts).
export function isShortMapsLink(url: string): boolean {
  if (!isMapsLink(url)) return false;
  const host = new URL(url).hostname;
  return host === "maps.app.goo.gl" || host === "goo.gl";
}

const NUMBER = String.raw`-?\d{1,3}(?:\.\d+)?`;
const PIN = new RegExp(`!3d(${NUMBER})!4d(${NUMBER})`, "g");
const CENTRE = new RegExp(`/@(${NUMBER}),(${NUMBER})`);

const decode = (value: string) => {
  try {
    return decodeURIComponent(value.replace(/\+/g, " ")).trim();
  } catch {
    return ""; // a broken % code
  }
};

// The name or the words searched for in a link's address.
function wordsFrom({ pathname, searchParams }: URL): string | undefined {
  const named = pathname.match(/^\/maps\/(?:place|search)\/([^/@][^/]*)/);
  return (named && decode(named[1])) || searchParams.get("query")?.trim() || searchParams.get("q")?.trim();
}

// Only digits, signs and compass letters: a position written out, not words.
const COORDINATES = /^(?:loc:)?[-+\d\s.,;°º'’"″′NSEW]+$/i;

// The words a full Google Maps link names its place by, for reading without a map. Never its
// coordinates. Null when the link has none.
export function placeWords(url: string): string | null {
  if (!isMapsLink(url) || isShortMapsLink(url)) return null;
  const parsed = new URL(url);
  if (parsed.pathname.startsWith("/maps/dir")) return null;
  const words = wordsFrom(parsed);
  return words && !words.startsWith("place_id:") && !COORDINATES.test(words) ? words : null;
}

// What to look for on the map: the exact pin when the link has one, then the place's name or
// the words searched for, then the middle of the view. Null when the link names no one place,
// such as directions.
function placeIn(url: string): string | null {
  if (!isMapsLink(url) || isShortMapsLink(url)) return null;
  const parsed = new URL(url);
  const { pathname } = parsed;
  if (pathname.startsWith("/maps/dir")) return null;

  const pin = [...pathname.matchAll(PIN)].at(-1);
  if (pin) return `${pin[1]},${pin[2]}`;

  const words = wordsFrom(parsed);
  if (words) return words.startsWith("place_id:") ? null : words;

  const centre = pathname.match(CENTRE);
  return centre ? `${centre[1]},${centre[2]}` : null;
}

// The address of the small map for a full Google Maps link, or null when there is none to show.
// This form needs no Google key. Only the place is passed on, never the rest of the link.
export function mapEmbedUrl(url: string): string | null {
  const place = placeIn(url);
  return place && `https://www.google.com/maps?q=${encodeURIComponent(place)}&z=15&output=embed`;
}
