import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ useInstallWay: vi.fn() }));

vi.mock("@/components/use-install-way", () => ({ useInstallWay: mocks.useInstallWay }));
vi.mock("@/app/trips/actions", () => ({ closeInstallCardAction: vi.fn() }));

const loaded = await import("./install-card").catch((error: unknown) => String(error));

function card(way: "android" | "iphone" | "chat" | null) {
  if (typeof loaded === "string") return expect.fail(`src/components/install-card.tsx can't be used: ${loaded}`);
  mocks.useInstallWay.mockReturnValue(way);
  return renderToStaticMarkup(<loaded.InstallCard />);
}

const buttons = (html: string) =>
  [...html.matchAll(/<button[^>]*>([^]*?)<\/button>/g)].map(([, inside]) => inside.replace(/<[^>]+>/g, "").trim());

it("draws nothing where Sidequest can't be installed", () => {
  expect(card(null)).toBe("");
});

it.each([
  ["android", "Get the app"],
  ["iphone", "Show me how"],
  ["chat", "Copy the link"],
] as const)("shows the card with its own button (%s)", (way, button) => {
  const html = card(way);
  expect(html).toContain("Get the Sidequest app");
  expect(buttons(html)).toContain(button);
});
