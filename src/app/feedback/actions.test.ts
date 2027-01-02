import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

// What a sent message leaves behind, what a refused one gives back, and who is told. The real
// action, form, rules and notifyLater run; the stand-ins are Next.js, the session, the database
// functions (feedback.dev-db.test.ts) and the sender (notify.dev-db.test.ts).

const mocks = vi.hoisted(() => ({
  after: vi.fn(),
  getCurrentUser: vi.fn(),
  headers: vi.fn(),
  sendFeedback: vi.fn(),
  sendNotifications: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ after: mocks.after }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/headers", () => ({ headers: mocks.headers }));
vi.mock("@/lib/current-user", () => ({ getCurrentUser: mocks.getCurrentUser }));
vi.mock("@/lib/feedback", () => ({ sendFeedback: mocks.sendFeedback }));
vi.mock("@/lib/notify", () => ({ sendNotifications: mocks.sendNotifications }));

const ID = "7d0c2c0e-6f1a-4d1e-9a58-3f6c9b1a2d44";
const MESSAGE = "The amount box jumps when I pick VND.";
const ANDROID_CHROME =
  "Mozilla/5.0 (Linux; Android 15; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36";

async function send(fields: Record<string, string> = {}) {
  let actions;
  try {
    actions = await import("./actions");
  } catch (error) {
    return expect.fail(`src/app/feedback/actions.ts can't be used: ${error}`);
  }
  const form = new FormData();
  for (const [key, value] of Object.entries({ id: ID, kind: "bug", message: MESSAGE, screen: "costs", ...fields })) {
    form.set(key, value);
  }
  return actions.sendFeedbackAction({ errors: {}, values: { kind: "", message: "" }, outcome: "editing" }, form);
}

// What the form says goes along with the message, and the screen it really posts.
async function formWith(screen: "costs" | null, device: string | null) {
  let form;
  try {
    form = await import("@/components/feedback-form");
  } catch (error) {
    return expect.fail(`src/components/feedback-form.tsx can't be used: ${error}`);
  }
  const html = renderToStaticMarkup(createElement(form.FeedbackForm, { screen, device }));
  const box = html.match(/<input[^>]*name="screen"[^>]*>/)?.[0];
  return {
    alsoSent: [...html.matchAll(/<li[^>]*>([^]*?)<\/li>/g)].map(([, line]) => line!.replace(/<[^>]*>/g, "")),
    postedScreen: box?.match(/value="([^"]*)"/)?.[1] ?? "",
  };
}

let waiting: (() => unknown)[]; // what Next.js runs once the answer has gone out

// Sends the answer: runs what was waiting for it, and gives every event the sender then got.
async function afterTheAnswer() {
  for (const callback of waiting.splice(0)) await callback();
  return mocks.sendNotifications.mock.calls.splice(0).map(([event]) => event);
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  waiting = [];
  mocks.after.mockImplementation((callback: () => unknown) => void waiting.push(callback));
  mocks.getCurrentUser.mockResolvedValue({ id: "u1", name: "Maya", image: null });
  mocks.headers.mockResolvedValue(new Headers({ "user-agent": ANDROID_CHROME }));
  mocks.sendFeedback.mockResolvedValue("ok");
});

describe("what is stored", () => {
  it("is the message, the kind, and the screen and device the form shows, whatever else is posted", async () => {
    const state = await send({ device: "Mayas phone", tripId: "trip-1", tripName: "Saigon barkada", status: "fixed" });
    expect(state.outcome).toBe("sent");
    expect(mocks.sendFeedback.mock.calls).toEqual([
      ["u1", ID, { kind: "bug", message: MESSAGE, screen: "costs", device: "Android, Chrome" }],
    ]);
    expect(await formWith("costs", "Android, Chrome")).toEqual({
      alsoSent: ["Your name", "Screen: Costs", "Phone: Android, Chrome"],
      postedScreen: "costs",
    });
  });

  it("has no screen or device that Sidequest doesn't know, and the form shows none", async () => {
    mocks.headers.mockResolvedValue(new Headers({ "user-agent": "Mayas-Reader/8.4" }));
    await send({ screen: "/trips/trip-1/costs" });
    expect(mocks.sendFeedback.mock.calls).toEqual([
      ["u1", ID, { kind: "bug", message: MESSAGE, screen: null, device: null }],
    ]);
    expect(await formWith(null, null)).toEqual({ alsoSent: ["Your name"], postedScreen: "" });
  });
});

describe("a refused message", () => {
  const LONG = "a".repeat(1012);

  it("comes back with its words when no kind was picked", async () => {
    const state = await send({ kind: "" });
    expect(state).toMatchObject({ outcome: "editing", values: { message: MESSAGE } });
    expect(state.errors).toEqual({ kind: "Pick Bug or Suggestion first." });
    expect(mocks.sendFeedback).not.toHaveBeenCalled();
  });

  it.each([
    ["empty", "", "Write a few words first."],
    ["too long", LONG, "Your message is 1,012 characters. The most you can send is 1,000."],
  ])("comes back with its kind when it is %s", async (_, message, words) => {
    expect(await send({ message })).toEqual({
      outcome: "editing",
      errors: { message: words },
      values: { kind: "bug", message },
    });
    expect(mocks.sendFeedback).not.toHaveBeenCalled();
  });

  it("comes back whole when it is the 11th in 24 hours", async () => {
    mocks.sendFeedback.mockResolvedValue("limit");
    expect(await send()).toEqual({
      outcome: "editing",
      errors: {
        form: "You've sent 10 messages in the last 24 hours, which is the most we can take. Please send this one tomorrow.",
      },
      values: { kind: "bug", message: MESSAGE },
    });
  });
});

describe("telling the owner", () => {
  const event = { kind: "feedback", actorId: "u1", feedbackId: ID };

  it("happens once, and only after the answer has gone out", async () => {
    expect((await send()).outcome).toBe("sent");
    expect(mocks.sendNotifications).not.toHaveBeenCalled();
    expect(await afterTheAnswer()).toEqual([event]);
  });

  it("can fail without the message looking unsent", async () => {
    mocks.sendNotifications.mockRejectedValue(new Error("push is down"));
    expect((await send()).outcome).toBe("sent");
    expect(await afterTheAnswer()).toEqual([event]); // tried, and the failure went nowhere

    mocks.after.mockImplementation(() => {
      throw new Error("outside a request");
    });
    expect((await send()).outcome).toBe("sent");
    expect(mocks.after).toHaveBeenCalledTimes(2);
  });

  // The normal send at the end shows that the silence before it was a choice.
  it.each([
    ["a repeat", "sent", () => mocks.sendFeedback.mockResolvedValueOnce("repeat")],
    ["a refused one", "editing", () => mocks.sendFeedback.mockResolvedValueOnce("limit")],
    ["a failed one", "editing", () => mocks.sendFeedback.mockRejectedValueOnce(new Error("database down"))],
  ])("doesn't happen for %s, while the normal send does it", async (_, outcome, prepare) => {
    prepare();
    expect((await send()).outcome).toBe(outcome);
    expect(await afterTheAnswer()).toEqual([]);
    await send();
    expect(await afterTheAnswer()).toEqual([event]);
  });
});

it("sends someone signed out to the home page and saves nothing", async () => {
  mocks.getCurrentUser.mockRejectedValue(new Error("redirect:/"));
  // As an answer, so that a missing action reads as a failed expectation.
  expect(await send().catch((error: Error) => error.message)).toBe("redirect:/");
  expect(mocks.sendFeedback).not.toHaveBeenCalled();
});
