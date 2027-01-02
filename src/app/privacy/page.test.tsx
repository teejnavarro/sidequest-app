import { Suspense, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { prerenderToNodeStream } from "react-dom/static";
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

// The finished page, once the parts that wait for the session have arrived. Without a chunk
// limit, late parts stay in their own card instead of at the end of the page.
async function renderWhole() {
  const { prelude } = await prerenderToNodeStream(<PrivacyPage />, { progressiveChunkSize: Infinity });
  let html = "";
  for await (const chunk of prelude) html += chunk;
  return html;
}

const text = (html: string) =>
  html
    .replace(/<!--[^]*?-->|<[^>]+>/g, "")
    .replaceAll("&#x27;", "'")
    .replaceAll("&quot;", '"')
    .replaceAll("&amp;", "&")
    .replace(/\s+/g, " ")
    .trim();

const heading = (html: string) => [...html.matchAll(/<h1[^>]*>([^]*?)<\/h1>/g)].map(([, title]) => text(title));

// Every card's title and links, in the order they stand on the page.
const cards = (html: string) =>
  [...html.matchAll(/<section[^>]*>([^]*?)<\/section>/g)].map(([, card]) => ({
    title: text(card.match(/<h2[^>]*>([^]*?)<\/h2>/)?.[1] ?? ""),
    links: linksIn(card),
  }));

// A link is its address and its words together: "Delete my account" is also in a card's own words.
const linksIn = (html: string) =>
  [...html.matchAll(/<a ([^>]*)>([^]*?)<\/a>/g)].map(([, attributes, words]) => [
    attributes.match(/href="([^"]*)"/)?.[1],
    text(words),
  ]);

const contact = ["mailto:sidequestapprho@gmail.com", "sidequestapprho@gmail.com"];

const cardsWithoutLinks = [
  "The short version",
  "What we keep",
  "Why we keep it",
  "What we never ask for",
  "Who sees it",
  "What Sidequest's maker can see",
  "What's saved on phones",
  "Companies that help run it",
  "How long we keep it",
  "Deleting your account",
].map((title) => ({ title, links: [] as string[][] }));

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

  it("shows a signed-out visitor every card and no links but the contact address", async () => {
    const html = await renderWhole();
    expect(cards(html)).toEqual(cardsWithoutLinks);
    expect(linksIn(html)).toEqual([["/", "Sidequest"], contact]);
    expect(heading(html)).toEqual(["Your data and privacy"]);
  });

  it("gives someone signed in each link in its own card", async () => {
    mocks.getOptionalUserForPage.mockResolvedValue({ id: "u1", name: "Maya", image: null });
    const links: Record<string, string[][]> = {
      "What we keep": [
        ["/profile#notifications", "Choose your notifications"],
        ["/feedback", "See the feedback you sent"],
      ],
      "Who sees it": [["/profile#payment-details", "Check your payment details"]],
      "How long we keep it": [
        ["/trips", "Go to my trips"],
        ["/profile", "Change your details"],
      ],
      "Deleting your account": [["/profile/delete", "Delete my account"]],
    };
    const html = await renderWhole();
    expect(cards(html)).toEqual(cardsWithoutLinks.map(({ title }) => ({ title, links: links[title] ?? [] })));
    expect(heading(html)).toEqual(["Your data and privacy"]);
  });

  it("shows all the words, and none of the links, while the session is still being read", () => {
    mocks.getOptionalUserForPage.mockReturnValue(new Promise(() => {}));
    // This render doesn't wait: whatever sits behind the session is missing from it.
    const html = renderToStaticMarkup(<PrivacyPage />);
    expect(cards(html)).toEqual(cardsWithoutLinks);
    expect(linksIn(html)).toEqual([["/", "Sidequest"], contact]);
    expect(heading(html)).toEqual(["Your data and privacy"]);
    const words = text(html);
    // One sentence from each card that has links.
    for (const sentence of [
      "What you add to trips: trip names, places and dates, the names of people you add, ideas, votes, the schedule, bookings, costs and payments.",
      "Your email: nobody in your trips. We use it to sign you in.",
      "Trips stay until the trip's owner deletes them.",
      "Signing in again later starts a new, empty account.",
    ]) {
      expect(words).toContain(sentence);
    }
    // A real day, not the mockup's stand-in; the exact day moves with the merge.
    expect(words).toMatch(/Updated \d{1,2} [A-Z][a-z]+ 20\d\d\./);
  });
});
