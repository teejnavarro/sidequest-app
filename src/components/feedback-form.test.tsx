import { isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";
import { FeedbackForm } from "./feedback-form";

// The id that makes a second tap a repeat (feedback.dev-db.test.ts) is made in the browser. What
// the form shows and posts besides it is in src/app/feedback/actions.test.ts.

const mocks = vi.hoisted(() => ({ sendFeedbackAction: vi.fn(), waiting: [] as (() => Promise<unknown>)[] }));

vi.mock("@/app/feedback/actions", () => ({ sendFeedbackAction: mocks.sendFeedbackAction }));
// React runs a form's actions one after another; here they wait until the test runs them.
vi.mock("react", async (original) => ({
  ...(await original<typeof import("react")>()),
  useActionState: (action: (state: unknown, data: FormData) => Promise<unknown>, initial: unknown) => [
    initial,
    (data: FormData) => void mocks.waiting.push(() => action(initial, data)),
    false,
  ],
}));

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

function findForm(node: ReactNode): ReactElement<{ action: (data: FormData) => void }> | undefined {
  if (Array.isArray(node)) return node.map(findForm).find(Boolean);
  if (!isValidElement<{ children?: ReactNode; action: (data: FormData) => void }>(node)) return undefined;
  return node.type === "form" ? node : findForm(node.props.children);
}

// One open form: what a tap on Send does.
function openForm() {
  let tree: ReactNode;
  function Page() {
    return (tree = FeedbackForm({ screen: null, device: null }));
  }
  renderToStaticMarkup(<Page />);
  return () => findForm(tree)!.props.action(new FormData());
}

async function answerAll() {
  for (const run of mocks.waiting.splice(0)) await run();
}

let ids: unknown[];

beforeEach(() => {
  ids = [];
  mocks.waiting.length = 0;
  mocks.sendFeedbackAction.mockReset().mockImplementation(async (_: unknown, data: FormData) => {
    ids.push(data.get("id"));
    return { errors: {}, values: { kind: "", message: "" }, outcome: "sent" };
  });
});

it("sends a second tap with the first one's id, and the next message with a new one", async () => {
  const tap = openForm();
  tap();
  tap(); // waits behind the first, and runs after that one was saved
  await answerAll();
  tap();
  await answerAll();

  expect(ids).toEqual([expect.stringMatching(UUID), ids[0], expect.stringMatching(UUID)]);
  expect(ids[2]).not.toBe(ids[0]);
});

it("keeps the id when the answer got lost, so that trying again can't save twice", async () => {
  const tap = openForm();
  mocks.sendFeedbackAction.mockImplementationOnce(async (_: unknown, data: FormData) => {
    ids.push(data.get("id"));
    throw new TypeError("Failed to fetch");
  });
  tap();
  await answerAll();
  tap();
  await answerAll();

  expect(ids).toEqual([expect.stringMatching(UUID), ids[0]]);
});
