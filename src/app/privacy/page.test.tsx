import { Suspense, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import PrivacyPage from "./page";

const mocks = vi.hoisted(() => ({ getOptionalUserForPage: vi.fn() }));

vi.mock("@/lib/current-user", () => ({ getOptionalUserForPage: mocks.getOptionalUserForPage }));

type Kids = { children: ReactElement[] };

// The back link reads the session, so it sits inside Suspense: run it directly.
async function renderBand() {
  const suspense = (PrivacyPage() as ReactElement<Kids>).props.children.find((child) => child.type === Suspense)!;
  const band = (suspense.props as { children: ReactElement }).children;
  return renderToStaticMarkup(await (band.type as () => Promise<ReactElement>)());
}

// What shows before the session is read, and for every visitor.
function renderStatic() {
  const kids = (PrivacyPage() as ReactElement<Kids>).props.children;
  const suspense = kids.find((child) => child.type === Suspense)!;
  const fallback = (suspense.props as { fallback: ReactElement }).fallback;
  return renderToStaticMarkup(<>{[fallback, ...kids.filter((child) => child !== suspense)]}</>);
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getOptionalUserForPage.mockResolvedValue(null);
});

describe("PrivacyPage", () => {
  it("goes back to Profile when signed in", async () => {
    mocks.getOptionalUserForPage.mockResolvedValue({ id: "u1", name: "Maya", image: null });
    const html = await renderBand();
    expect(html).toContain('href="/profile"');
    expect(html).toContain("Profile");
    expect(html).not.toContain('href="/"');
  });

  it("goes back to the sign-in page when signed out", async () => {
    const html = await renderBand();
    expect(html).toContain('href="/"');
    expect(html).toContain("Sidequest");
    expect(html).not.toContain('href="/profile"');
  });

  it("shows the approved note to everyone without reading the session", () => {
    const html = renderStatic();
    expect(mocks.getOptionalUserForPage).not.toHaveBeenCalled();
    for (const title of ["What Sidequest keeps", "Who sees it", "Where it lives", "Deleting your account"]) {
      expect(html).toContain(`>${title}</h2>`);
    }
    expect(html).toContain("Your email: nobody.");
    expect(html).toContain('href="https://github.com/teejnavarro/sidequest-app"');
    expect(html).toContain(
      "A receipt photo on a cost: everyone in the trip right now. It stays with the trip if the person who added it deletes their account.",
    );
    // The day it was last changed; the exact day moves with the merge.
    expect(html).toMatch(/>Updated \d{1,2} [A-Z][a-z]+ 20\d\d\.</);
    // The fallback is the signed-out band, so the header is never empty.
    expect(html).toContain('href="/"');
  });

  it("says what notifications and feedback keep, and who delivers notifications", () => {
    const html = renderStatic().replaceAll("&#x27;", "'");
    const card = (title: string) => html.match(new RegExp(`<h2[^>]*>${title}</h2>[^]*?</section>`))?.[0] ?? "";
    const kept = [...card("What Sidequest keeps").matchAll(/<li[^>]*>([^]*?)<\/li>/g)].map(([, line]) => line);
    expect(kept.slice(-2)).toEqual([
      "If you turn on notifications: an address your phone gives us so they can reach it.",
      "Feedback you send, with the screen you were on and your phone and browser type.",
    ]);
    expect(card("Where it lives")).toContain(
      "no ads or trackers of its own. Apple, Google or your browser's maker delivers notifications, if you turn them on.",
    );
  });

  it("says what is saved on phones, after what Sidequest keeps", () => {
    const html = renderStatic().replaceAll("&#x27;", "'");
    const card = html.match(/<section[^>]*><h2[^>]*>What's saved on phones<\/h2>[^]*?<\/section>/)?.[0] ?? "";
    expect([...card.matchAll(/<li[^>]*>([^]*?)<\/li>/g)].map(([, line]) => line)).toEqual([
      "If you get the app, your current and upcoming trips are saved on your phone so they open with no signal.",
      "Your friends' phones save your payment details the same way.",
      "Those details are hidden on a phone that has had no internet for 7 days. Once it's back online, trips that person has left are erased.",
      "Signing out erases everything saved on that phone.",
    ]);
    const titles = [...html.matchAll(/<h2[^>]*>([^<]*)<\/h2>/g)].map(([, title]) => title);
    expect(titles.slice(0, 3)).toEqual(["What Sidequest keeps", "What's saved on phones", "Who sees it"]);
  });
});
