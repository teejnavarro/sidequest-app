import { readImage } from "@/lib/blob-store";
import { getCurrentUser } from "@/lib/current-user";
import { imageResponse, notFoundResponse } from "@/lib/image-response";
import { openQr } from "@/lib/payment-lock";
import { getQrForViewer } from "@/lib/payments";

// A saved QR image. The person who saved it and anyone in a trip with them right now get the
// picture; everyone else gets the same "not found" as a missing account. So does a file that
// can't be read in full or can't be opened.
export async function GET(_request: Request, { params }: { params: Promise<{ accountId: string }> }) {
  const { accountId } = await params;
  const user = await getCurrentUser();
  const path = await getQrForViewer(accountId, user.id);
  if (!path) return notFoundResponse();
  const image = await readImage(path);
  if (!image) return notFoundResponse();
  let stored: Uint8Array;
  try {
    stored = new Uint8Array(await new Response(image.stream).arrayBuffer());
  } catch {
    return notFoundResponse();
  }
  const picture = openQr(accountId, path, stored);
  return picture ? imageResponse(picture.bytes) : notFoundResponse();
}
