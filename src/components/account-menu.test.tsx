import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { AccountMenu } from "./account-menu";

const mocks = vi.hoisted(() => ({ useInstallWay: vi.fn() }));

vi.mock("@/components/use-install-way", () => ({ useInstallWay: mocks.useInstallWay }));
vi.mock("@/app/actions", () => ({ signOut: vi.fn() }));

// The words of every link and button, in order. The first is the face that opens the menu.
function lines(way: "android" | "iphone" | "chat" | null) {
  mocks.useInstallWay.mockReturnValue(way);
  const html = renderToStaticMarkup(<AccountMenu owner={false}>Maya</AccountMenu>);
  return [...html.matchAll(/<(a|button) [^>]*>([^]*?)<\/\1>/g)].map(([, , inside]) => inside.replace(/<[^>]+>/g, ""));
}

it.each(["android", "iphone", "chat"] as const)(
  "has Get the app only where Sidequest can be installed (%s), and the rest of the menu always",
  (way) => {
    expect({ can: lines(way), cannot: lines(null) }).toEqual({
      can: ["Maya", "Profile", "Get the app", "Send feedback", "Sign out"],
      cannot: ["Maya", "Profile", "Send feedback", "Sign out"],
    });
  },
);
