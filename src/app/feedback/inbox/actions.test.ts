import { beforeEach, describe, expect, it, vi } from "vitest";

// How saving an answer ends, and who is told. The real action and notifyLater run; the stand-ins
// are Next.js, the session, the database functions (feedback.dev-db.test.ts) and the sender
// (notify.dev-db.test.ts).

const mocks = vi.hoisted(() => ({
  after: vi.fn(),
  answerFeedback: vi.fn(),
  getCurrentUser: vi.fn(),
  sendNotifications: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ after: mocks.after }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`redirect:${url}`);
  },
  notFound: () => {
    throw new Error("not-found");
  },
}));
vi.mock("@/lib/current-user", () => ({ getCurrentUser: mocks.getCurrentUser }));
vi.mock("@/lib/feedback", () => ({ answerFeedback: mocks.answerFeedback }));
vi.mock("@/lib/notify", () => ({ sendNotifications: mocks.sendNotifications }));

const ID = "7d0c2c0e-6f1a-4d1e-9a58-3f6c9b1a2d44";
const INBOX = "redirect:/feedback/inbox";

// Saves an answer to its end: what it answers, or the page it goes to.
async function save() {
  let actions: typeof import("./actions");
  try {
    actions = await import("./actions");
  } catch (error) {
    return expect.fail(`src/app/feedback/inbox/actions.ts can't be used: ${error}`);
  }
  const form = new FormData();
  for (const [key, value] of Object.entries({ id: ID, status: "planned", reply: "Good idea." })) form.set(key, value);
  return actions.answerFeedbackAction({} as never, form).catch((error: Error) => error.message);
}

let waiting: (() => unknown)[]; // what Next.js runs once the answer has gone out

async function afterTheAnswer() {
  for (const callback of waiting.splice(0)) await callback();
  return mocks.sendNotifications.mock.calls.splice(0).map(([event]) => event);
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  waiting = [];
  mocks.after.mockImplementation((callback: () => unknown) => void waiting.push(callback));
  mocks.getCurrentUser.mockResolvedValue({ id: "owner-1", name: "Ana", image: null });
  mocks.answerFeedback.mockResolvedValue({ replied: true });
});

it("answers not found when the message isn't theirs to answer, and tells nobody", async () => {
  mocks.answerFeedback.mockResolvedValue(null);
  expect(await save()).toBe("not-found");
  expect(mocks.answerFeedback).toHaveBeenCalledWith("owner-1", ID, { status: "planned", reply: "Good idea." });
  expect(await afterTheAnswer()).toEqual([]);
});

it("sends someone signed out to the home page and saves nothing", async () => {
  mocks.getCurrentUser.mockRejectedValue(new Error("redirect:/"));
  expect(await save()).toBe("redirect:/");
  expect(mocks.answerFeedback).not.toHaveBeenCalled();
});

describe("telling the sender", () => {
  const event = { kind: "replies", actorId: "owner-1", feedbackId: ID };

  it("happens once for a new reply, and only after the answer has gone out", async () => {
    expect(await save()).toBe(INBOX);
    expect(mocks.sendNotifications).not.toHaveBeenCalled();
    expect(await afterTheAnswer()).toEqual([event]);
  });

  it("can fail without the save looking failed", async () => {
    mocks.sendNotifications.mockRejectedValue(new Error("push is down"));
    expect(await save()).toBe(INBOX);
    expect(await afterTheAnswer()).toEqual([event]); // tried, and the failure went nowhere

    mocks.after.mockImplementation(() => {
      throw new Error("outside a request");
    });
    expect(await save()).toBe(INBOX);
    expect(mocks.after).toHaveBeenCalledTimes(2);
  });

  // When a save counts as a new reply is decided in feedback.ts: see feedback.dev-db.test.ts.
  it("doesn't happen without a new reply", async () => {
    mocks.answerFeedback.mockResolvedValue({ replied: false });
    expect(await save()).toBe(INBOX);
    expect(await afterTheAnswer()).toEqual([]);
  });
});
