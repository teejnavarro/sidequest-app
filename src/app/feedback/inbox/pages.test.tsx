import { isValidElement, Suspense, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";
import MessagePage from "./[feedbackId]/page";
import InboxPage from "./page";

// Who may see the inbox is decided in feedback.ts (feedback.dev-db.test.ts). Its "no" must reach
// the visitor as "not found" on both pages.

const mocks = vi.hoisted(() => ({
  getCurrentUserForPage: vi.fn(),
  listInbox: vi.fn(),
  getInboxItem: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("not-found");
  },
}));
vi.mock("@/lib/current-user", () => ({ getCurrentUserForPage: mocks.getCurrentUserForPage }));
vi.mock("@/lib/feedback", () => ({ listInbox: mocks.listInbox, getInboxItem: mocks.getInboxItem }));
vi.mock("@/app/feedback/inbox/actions", () => ({ answerFeedbackAction: vi.fn() }));

// The part that waits inside Suspense, wherever it is in the page.
function waitingPart(node: ReactNode): ReactElement | undefined {
  if (Array.isArray(node)) return node.map(waitingPart).find(Boolean);
  if (!isValidElement<{ children?: ReactNode }>(node)) return undefined;
  return node.type === Suspense ? (node.props.children as ReactElement) : waitingPart(node.props.children);
}

// The page as text, or how it ended instead.
async function open(page: ReactNode) {
  const part = waitingPart(page);
  expect(part, "the page waits inside Suspense").toBeDefined();
  try {
    return renderToStaticMarkup(await (part!.type as (props: unknown) => Promise<ReactElement>)(part!.props));
  } catch (error) {
    return (error as Error).message;
  }
}

const openInbox = () => open(InboxPage({ searchParams: Promise.resolve({}) }));
const openMessage = () => open(MessagePage({ params: Promise.resolve({ feedbackId: "f1" }) }));

beforeEach(() => {
  vi.resetAllMocks();
  mocks.getCurrentUserForPage.mockResolvedValue({ id: "u1", name: "Maya", image: null });
});

it("shows the inbox only when feedback.ts gives it, and not found otherwise", async () => {
  mocks.listInbox.mockResolvedValue(null);
  expect(await openInbox()).toBe("not-found");
  expect(mocks.listInbox).toHaveBeenCalledWith("u1", "new");

  mocks.listInbox.mockResolvedValue({ counts: { new: 0, planned: 0, fixed: 0, "not-planned": 0 }, items: [] });
  expect(await openInbox()).toContain("Nothing new");
});

it("answers not found for one message that feedback.ts doesn't give", async () => {
  mocks.getInboxItem.mockResolvedValue(null);
  expect(await openMessage()).toBe("not-found");
  expect(mocks.getInboxItem).toHaveBeenCalledWith("u1", "f1");
});
