import "server-only";

// The one account that reads and answers feedback: the id in OWNER_USER_ID, a setting, so that it
// is never in the public code. With it missing or blank, nobody is the owner.

export function ownerId(): string | null {
  return process.env.OWNER_USER_ID?.trim() || null;
}

export function isOwner(userId: string): boolean {
  const owner = ownerId();
  return owner !== null && userId === owner;
}
