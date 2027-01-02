// Sidequest sends a request to whatever address a phone registers, so only the real push
// services get through.

const EXACT_HOST = "fcm.googleapis.com";
const HOST_ENDINGS = [".push.apple.com", ".push.services.mozilla.com", ".notify.windows.com"];
const ADDRESS_MAX = 2000;

// 65 bytes starting with 4, and 16 bytes, both in base64url.
const P256DH = /^B[A-P][A-Za-z0-9_-]{85}$/;
const AUTH = /^[A-Za-z0-9_-]{22}$/;

function isPushAddress(address: string): boolean {
  if (address.length > ADDRESS_MAX || !URL.canParse(address)) return false;
  const url = new URL(address);
  return (
    // As the browser writes it, which also catches a written-out default port.
    url.href === address &&
    url.protocol === "https:" &&
    !url.username &&
    !url.password &&
    !url.port &&
    (url.hostname === EXACT_HOST || HOST_ENDINGS.some((ending) => url.hostname.endsWith(ending)))
  );
}

export function readPhone(value: unknown): { address: string; p256dh: string; auth: string } | null {
  const { address, p256dh, auth } = (value ?? {}) as Record<string, unknown>;
  if (typeof address !== "string" || typeof p256dh !== "string" || typeof auth !== "string") return null;
  return isPushAddress(address) && P256DH.test(p256dh) && AUTH.test(auth) ? { address, p256dh, auth } : null;
}
