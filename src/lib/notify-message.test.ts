import { expect, it } from "vitest";

// The words of a notification, exactly as approved, and the page a tap opens. That no amount is
// sent is checked on the real message in notify.dev-db.test.ts.

const trip = { tripId: "t1", tripName: "Saigon barkada" };

async function messageFor(facts: Record<string, unknown>) {
  let words;
  try {
    words = await import("./notify-message");
  } catch (error) {
    return expect.fail(`src/lib/notify-message.ts can't be used: ${error}`);
  }
  return words.messageFor({ ...trip, ...facts } as never);
}

it.each([
  [
    "a cost",
    { kind: "costs", actorName: "Ben Lim", costId: "c1", name: "Dinner at Quán Bụi" },
    "Ben added Dinner at Quán Bụi",
    "/trips/t1/costs/c1",
  ],
  [
    "a payment",
    { kind: "payments", actorName: "Carla Diaz", paymentId: "p1" },
    "Carla recorded a payment with you",
    "/trips/t1/costs/payments/p1",
  ],
  [
    "a stay",
    { kind: "bookings", actorName: "Carla Diaz", bookingId: "b1", bookingKind: "stay", name: "Maison Lê", flightNumber: null },
    "Carla added a stay: Maison Lê",
    "/trips/t1/bookings#booking-b1",
  ],
  [
    "a flight",
    {
      kind: "bookings",
      actorName: "Carla Diaz",
      bookingId: "b2",
      bookingKind: "flight",
      name: "Cebu Pacific",
      flightNumber: "5J 5741",
    },
    "Carla added a flight: Cebu Pacific 5J 5741",
    "/trips/t1/bookings#booking-b2",
  ],
  ["a schedule change", { kind: "schedule", actorName: "Ana Reyes" }, "Ana changed the schedule", "/trips/t1/schedule"],
  [
    "a new idea",
    { kind: "ideas", actorName: "Ana Reyes", name: "Củ Chi tunnels" },
    "Ana added an idea: Củ Chi tunnels",
    "/trips/t1/ideas",
  ],
  [
    "an approved idea",
    { kind: "approvals", actorName: "Ben Lim", name: "Củ Chi tunnels" },
    "Ben approved Củ Chi tunnels",
    "/trips/t1/ideas",
  ],
  ["a new person", { kind: "people", actorName: "Dana Cruz" }, "Dana joined the trip", "/trips/t1/invite#people"],
])("says %s in the approved words, with the first name only", async (_, facts, line, url) => {
  expect(await messageFor(facts)).toEqual({ title: "Saigon barkada", line, url });
});

// These two have no trip, so they get no trip facts.
it.each([
  ["a reply", { kind: "replies" }, "You have a reply to your feedback", "/feedback"],
  [
    "a bug",
    { kind: "feedback", feedbackId: "f1", feedbackKind: "bug", actorName: "Ben Lim" },
    "New bug from Ben",
    "/feedback/inbox/f1",
  ],
  [
    "a suggestion",
    { kind: "feedback", feedbackId: "f2", feedbackKind: "suggestion", actorName: "Ben Lim" },
    "New suggestion from Ben",
    "/feedback/inbox/f2",
  ],
])("says %s in the approved words, under Sidequest's own name", async (_, facts, line, url) => {
  const { messageFor: wordsOf } = await import("./notify-message");
  await expect((async () => wordsOf(facts as never))()).resolves.toEqual({ title: "Sidequest", line, url });
});

it("cuts a line over 120 characters so that it is 120 with the …, and never through an emoji", async () => {
  const lineFor = async (name: string) =>
    (await messageFor({ kind: "costs", actorName: "Ben Lim", costId: "c1", name })).line;
  const start = "Ben added "; // 10 characters

  expect(await lineFor("a".repeat(110))).toBe(start + "a".repeat(110));
  expect(await lineFor("a".repeat(111))).toBe(`${start}${"a".repeat(109)}…`);
  // The family is one picture made of seven characters, and only one would still fit.
  expect(await lineFor(`${"a".repeat(108)}👨‍👩‍👧‍👦 and more`)).toBe(`${start}${"a".repeat(108)}…`);
});
