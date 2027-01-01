// The answers the QR and receipt routes give. Every refusal is the same 404 (a missing file, a
// missing account and "not yours" look identical), and a found image is never cached or sniffed.
// The route sends the bytes itself: it never redirects to the Blob address.

export const privateHeaders = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };

export function notFoundResponse(): Response {
  return new Response("Not found", { status: 404, headers: privateHeaders });
}

export function imageResponse(body: ReadableStream<Uint8Array> | Uint8Array<ArrayBuffer>): Response {
  return new Response(body, {
    headers: { ...privateHeaders, "Content-Type": "image/jpeg", "Content-Disposition": "inline" },
  });
}
