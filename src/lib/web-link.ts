// Links people paste. Only web addresses count, so nothing like javascript: can ever become
// a link.
export function isWebLink(value: string): boolean {
  try {
    const { protocol } = new URL(value);
    return protocol === "http:" || protocol === "https:";
  } catch {
    return false;
  }
}

// Checks an optional link box. Blank means none.
export function readLink(raw: string, max: number): { link: string | null } | { error: string } {
  const link = raw.trim();
  if (link === "") return { link: null };
  if (!isWebLink(link)) return { error: "Paste a full link, starting with https://" };
  if (Array.from(link).length > max) return { error: "That link is too long." };
  return { link };
}

// A stay saves its Google Maps link. Bookings from before that hold a typed address instead:
// those keep the address to read, and their link searches for it in Google Maps.
export function placeOf(saved: string | null): { link: string | null; address: string | null } {
  if (saved === null) return { link: null, address: null };
  if (isWebLink(saved)) return { link: saved, address: null };
  return {
    link: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(saved)}`,
    address: saved,
  };
}
