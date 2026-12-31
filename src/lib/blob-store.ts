import "server-only";
import { del, get, put } from "@vercel/blob";

// The only place that talks to Vercel Blob. QR codes, receipts and cost photos live in a PRIVATE store:
// nothing here gives out a link, so every image is read through a route that first checks
// who is asking (see src/lib/payments.ts). Pages and actions never import @vercel/blob.
// Receipts and cost photos are stored as JPEG; a QR is stored only locked (src/lib/payment-lock.ts).
// The token comes from BLOB_READ_WRITE_TOKEN (local) or Vercel's own sign-in (deployed).

export type ImageFolder = "receipts" | "cost-photos";

// Saves a JPEG under a new random name and returns that name (the pathname), like "receipts/<uuid>.jpg".
export async function putImage(folder: ImageFolder, bytes: Uint8Array): Promise<string> {
  const result = await put(`${folder}/${crypto.randomUUID()}.jpg`, Buffer.from(bytes), {
    access: "private",
    contentType: "image/jpeg",
    addRandomSuffix: false,
  });
  return result.pathname;
}

// Saves a locked QR. It is not a picture until it is opened, hence ".bin".
export async function putLockedQr(bytes: Uint8Array): Promise<string> {
  const result = await put(`qr/${crypto.randomUUID()}.bin`, Buffer.from(bytes), {
    access: "private",
    contentType: "application/octet-stream",
    addRandomSuffix: false,
  });
  return result.pathname;
}

// The file, or null when it is not there (or the store can't be reached). An abortSignal also
// ends the reading of the stream.
export async function readImage(pathname: string, options?: { abortSignal?: AbortSignal }) {
  try {
    const result = await get(pathname, { access: "private", ...options });
    return result && result.statusCode === 200 ? result : null;
  } catch {
    return null;
  }
}

// Removes files. A file left behind is harmless and a failed page is not, so a failure is
// logged as a fixed code only: never a pathname or a token.
export async function deleteImages(pathnames: string[]): Promise<void> {
  if (pathnames.length === 0) return;
  try {
    await del(pathnames);
  } catch {
    console.error("blob-delete-failed");
  }
}
