import "server-only";
import { cacheLife } from "next/cache";
import { isShortMapsLink } from "@/lib/map-embed";

// Asks Google which full link a short one stands for, or null. Only Google's own short links
// are ever asked for, and the answer is read, not followed, so a pasted link can't send the
// server anywhere else. The answer is remembered, so Google is not asked on every visit.
export async function fullMapsLink(shortLink: string): Promise<string | null> {
  "use cache: remote";
  let full: string | null = null;
  if (isShortMapsLink(shortLink)) {
    try {
      const response = await fetch(shortLink, { redirect: "manual", signal: AbortSignal.timeout(3000) });
      full = response.headers.get("location");
    } catch {
      // Slow or unreachable: no map this time.
    }
  }
  // Where a link leads doesn't change. A miss is tried again soon.
  if (full) cacheLife("max");
  else cacheLife("minutes");
  return full;
}
