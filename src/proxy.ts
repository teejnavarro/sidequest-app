import { NextResponse, type NextRequest } from "next/server";
import { getSessionCookie } from "better-auth/cookies";

// Optimistic check only (cookie exists). Pages re-check on the server.
//
// One request gets through without a cookie: a Server Action's POST under /feedback. The redirect
// below isn't an answer an open page can read, so someone signed out in another tab would see
// "Couldn't send" forever. The action checks the session itself and sends them home, as both
// feedback actions and all three feedback pages do.
export async function proxy(request: NextRequest) {
  const feedbackAction =
    request.method === "POST" &&
    request.headers.has("next-action") &&
    /^\/feedback(\/|$)/.test(request.nextUrl.pathname);
  if (!getSessionCookie(request) && !feedbackAction) {
    return NextResponse.redirect(new URL("/", request.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/trips/:path*", "/profile/:path*", "/feedback/:path*"],
};
