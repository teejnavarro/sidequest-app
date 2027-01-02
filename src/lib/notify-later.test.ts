import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { joinTripAction } from "@/app/join/actions";
import { createBookingAction, deleteBookingAction, updateBookingAction } from "@/app/trips/[tripId]/bookings/actions";
import { deleteCostAction, restoreCostAction, reviewOrSaveCostAction } from "@/app/trips/[tripId]/costs/actions";
import { deletePaymentAction, recordPaymentAction } from "@/app/trips/[tripId]/costs/payments/actions";
import {
  approveAction,
  createIdeaAction,
  deleteIdeaAction,
  moveBackAction,
  updateIdeaAction,
} from "@/app/trips/[tripId]/ideas/actions";
import {
  addToScheduleAction,
  moveItemToDayAction,
  moveScheduleItemAction,
  removeScheduleItemAction,
} from "@/app/trips/[tripId]/schedule/actions";

// Which saves tell people, and that telling them never changes how a save ends. The real actions
// and the real notifyLater run; the stand-ins are Next.js, the database functions and the sender,
// which notify.dev-db.test.ts covers.

const mocks = vi.hoisted(() => ({
  after: vi.fn(),
  sendNotifications: vi.fn(),
  user: vi.fn(),
  saves: {
    createCost: vi.fn(),
    updateCost: vi.fn(),
    deleteCost: vi.fn(),
    restoreCost: vi.fn(),
    getCostForMember: vi.fn(),
    setCostPhotoForMember: vi.fn(),
  },
  payments: { getPayPageForMember: vi.fn(), recordPayment: vi.fn(), deletePayment: vi.fn() },
  bookings: { createBooking: vi.fn(), updateBooking: vi.fn(), deleteBooking: vi.fn() },
  schedule: {
    addIdeaToSchedule: vi.fn(),
    addNewItem: vi.fn(),
    getScheduleItemForMember: vi.fn(),
    moveScheduleItem: vi.fn(),
    removeScheduleItem: vi.fn(),
    setScheduleItemDay: vi.fn(),
  },
  ideas: {
    createIdea: vi.fn(),
    updateIdea: vi.fn(),
    deleteIdea: vi.fn(),
    setVote: vi.fn(),
    approveIdea: vi.fn(),
    unapproveIdea: vi.fn(),
  },
  trips: {
    getTripForMember: vi.fn(),
    listCostPeople: vi.fn(),
    joinTripByInviteCode: vi.fn(),
    listUnclaimedGuestsByInviteCode: vi.fn(),
    getTripByInviteCode: vi.fn(),
    hasLeftSpot: vi.fn(),
  },
}));

vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ after: mocks.after }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`redirect:${url}`);
  },
}));
vi.mock("@/lib/notify", () => ({ sendNotifications: mocks.sendNotifications }));
vi.mock("@/lib/auth", () => ({ auth: {} }));
vi.mock("@/lib/current-user", () => ({ getCurrentUser: mocks.user, getOptionalUser: mocks.user }));
vi.mock("@/lib/blob-store", () => ({ putImage: async () => "x.jpg", deleteImages: async () => {} }));
vi.mock("@/lib/costs", () => mocks.saves);
vi.mock("@/lib/payments", () => mocks.payments);
vi.mock("@/lib/bookings", () => mocks.bookings);
vi.mock("@/lib/schedule", () => mocks.schedule);
vi.mock("@/lib/ideas", () => mocks.ideas);
vi.mock("@/lib/trips", () => mocks.trips);

const COST_ID = "7d0c2c0e-6f1a-4d1e-9a58-3f6c9b1a2d44";
const PAYMENT_ID = "2b8f4a1c-93d7-4e02-8c65-d1a7e0f35b96";
const CODE = "3f2b8c1e-9a4d-4e7b-8c11-5d6a7b9e0f12";
const OPENED = "2027-03-12T10:00:00.123Z";

function form(fields: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries({ tripId: "trip-1", ...fields })) data.set(key, value);
  return data;
}

// Runs an action to its end: what it answers, or the page it goes to.
const endOf = (run: () => Promise<unknown>) => run().catch((error: Error) => error.message);

const none = {} as never; // the earlier form state, which no action reads

const cost = (fields: Record<string, string> = {}) => () =>
  reviewOrSaveCostAction(
    none,
    form({
      costId: COST_ID,
      mode: "new",
      step: "save",
      description: "Dinner",
      amount: "1,000",
      paidBy: "a",
      sharedBy: "a",
      spentOn: "2027-03-12",
      updatedAt: OPENED,
      ...fields,
    }),
  );
const payment = () =>
  recordPaymentAction(none, form({ paymentId: PAYMENT_ID, fromSpot: "a", toSpot: "b", amount: "900", method: "gcash" }));
const stay = { bookingId: "booking-1", kind: "stay", name: "Maison Lê", startDay: "2027-05-08", endDay: "2027-05-10" };
const item = { itemId: "item-1", kind: "new", name: "Airport transfer", day: "2027-05-09", slot: "morning" };
const idea = { ideaId: "idea-1", name: "Chợ Bến Thành", type: "sightseeing", duration: "half" };
const ids = { costId: COST_ID, paymentId: PAYMENT_ID, bookingId: "booking-1", itemId: "item-1", ideaId: "idea-1" };
const join = () => joinTripAction(none, form({ code: CODE }));

type Quiet = [label: string, run: () => Promise<unknown>, refuse?: () => void];
type Save = {
  name: string;
  run: () => Promise<unknown>;
  end: unknown;
  event: Record<string, string>;
  quiet: Quiet[]; // what sends nothing
};

const by = { tripId: "trip-1", actorId: "u1" };
const DAY_9 = "redirect:/trips/trip-1/schedule#day-2027-05-09";

const saves: Save[] = [
  {
    name: "a new cost",
    run: cost(),
    end: "redirect:/trips/trip-1/costs",
    event: { kind: "costs", ...by, costId: COST_ID },
    quiet: [
      ["a repeat", cost(), () => mocks.saves.createCost.mockResolvedValue("repeat")],
      ["a refused one", cost(), () => mocks.saves.createCost.mockResolvedValue("not-found")],
      ["a failed one", cost(), () => mocks.saves.createCost.mockRejectedValue(new Error("database down"))],
      ["only reviewing it", cost({ step: "review" })],
      ["an edit", cost({ mode: "edit" })],
      ["a deletion", () => deleteCostAction(none, form(ids))],
      ["a restored one", () => restoreCostAction(none, form(ids))],
    ],
  },
  {
    name: "a payment",
    run: payment,
    end: "redirect:/trips/trip-1/costs/balances",
    event: { kind: "payments", ...by, paymentId: PAYMENT_ID },
    quiet: [
      ["a repeat", payment, () => mocks.payments.recordPayment.mockResolvedValue("repeat")],
      ["a refused one", payment, () => mocks.payments.recordPayment.mockResolvedValue("not-allowed")],
      ["a deletion", () => deletePaymentAction(none, form(ids))],
    ],
  },
  {
    name: "a booking",
    run: () => createBookingAction(none, form(stay)),
    end: "redirect:/trips/trip-1/bookings#booking-booking-1",
    event: { kind: "bookings", ...by, bookingId: "booking-1" },
    quiet: [
      ["a refused one", () => createBookingAction(none, form(stay)), () => mocks.bookings.createBooking.mockResolvedValue(null)],
      ["an edit", () => updateBookingAction(none, form(stay))],
      ["a deletion", () => deleteBookingAction(none, form(ids))],
    ],
  },
  {
    name: "a new schedule item",
    run: () => addToScheduleAction(none, form(item)),
    end: DAY_9,
    event: { kind: "schedule", ...by },
    quiet: [
      ["a refused one", () => addToScheduleAction(none, form(item)), () => mocks.schedule.addNewItem.mockResolvedValue(null)],
    ],
  },
  {
    name: "an idea put on the schedule",
    run: () => addToScheduleAction(none, form({ ...item, kind: "idea", ideaId: "idea-1" })),
    end: DAY_9,
    event: { kind: "schedule", ...by },
    quiet: [
      [
        "one that is already on it",
        () => addToScheduleAction(none, form({ ...item, kind: "idea", ideaId: "idea-1" })),
        () => mocks.schedule.addIdeaToSchedule.mockResolvedValue(null),
      ],
    ],
  },
  {
    name: "a moved schedule item",
    run: () => moveScheduleItemAction(none, form(item)),
    end: DAY_9,
    event: { kind: "schedule", ...by },
    quiet: [
      [
        "a refused move",
        () => moveScheduleItemAction(none, form(item)),
        () => mocks.schedule.moveScheduleItem.mockResolvedValue(false),
      ],
    ],
  },
  {
    name: "a dragged schedule item",
    run: () => moveItemToDayAction("trip-1", "item-1", "2027-05-09"),
    end: {},
    event: { kind: "schedule", ...by },
    quiet: [
      [
        "a refused drag",
        () => moveItemToDayAction("trip-1", "item-1", "2027-05-09"),
        () => mocks.schedule.setScheduleItemDay.mockResolvedValue(false),
      ],
    ],
  },
  {
    name: "a removed schedule item",
    run: () => removeScheduleItemAction(none, form(ids)),
    end: "redirect:/trips/trip-1/schedule#day-2027-05-08",
    event: { kind: "schedule", ...by },
    quiet: [
      [
        "one that was already gone",
        () => removeScheduleItemAction(none, form(ids)),
        () => mocks.schedule.removeScheduleItem.mockResolvedValue(false),
      ],
    ],
  },
  {
    name: "a new idea",
    run: () => createIdeaAction(none, form(idea)),
    end: "redirect:/trips/trip-1/ideas",
    event: { kind: "ideas", ...by, ideaId: "idea-1" },
    quiet: [
      ["a refused one", () => createIdeaAction(none, form(idea)), () => mocks.ideas.createIdea.mockResolvedValue(null)],
      ["an edit", () => updateIdeaAction(none, form(idea))],
      ["a deletion", () => deleteIdeaAction(none, form(ids))],
    ],
  },
  {
    name: "an approved idea",
    run: () => approveAction(none, form(ids)),
    end: {},
    event: { kind: "approvals", ...by, ideaId: "idea-1" },
    quiet: [
      ["one that was already approved", () => approveAction(none, form(ids)), () => mocks.ideas.approveIdea.mockResolvedValue(false)],
      ["one moved back", () => moveBackAction(none, form(ids))],
    ],
  },
  {
    name: "a new person",
    run: join,
    end: "redirect:/trips/trip-1/schedule",
    event: { kind: "people", ...by },
    quiet: [
      [
        "a second join",
        join,
        () => mocks.trips.joinTripByInviteCode.mockResolvedValue({ tripId: "trip-1", joined: false }),
      ],
      ["a spot that was just taken", join, () => mocks.trips.joinTripByInviteCode.mockResolvedValue("taken")],
      ["a link that isn't working", join, () => mocks.trips.joinTripByInviteCode.mockResolvedValue(null)],
    ],
  },
];

let waiting: (() => unknown)[]; // what Next.js runs once the answer has gone out

// Sends the answer: runs what was waiting for it, and gives every event the sender then got.
async function afterTheAnswer() {
  for (const callback of waiting.splice(0)) await callback();
  return mocks.sendNotifications.mock.calls.splice(0).map(([event]) => event);
}

function everythingWorks() {
  const trip = { id: "trip-1", startDate: "2027-05-08", endDate: "2027-05-12", timeZone: "Asia/Ho_Chi_Minh", currency: "PHP" };
  const person = { name: "Maya", isGuest: false, hasLeft: false };
  mocks.user.mockResolvedValue({ id: "u1", name: "Maya", image: null });
  mocks.trips.getTripForMember.mockResolvedValue(trip);
  mocks.trips.listCostPeople.mockResolvedValue([{ id: "u1", spotId: "a", image: null, ...person }]);
  mocks.trips.joinTripByInviteCode.mockResolvedValue({ tripId: "trip-1", joined: true });
  mocks.trips.listUnclaimedGuestsByInviteCode.mockResolvedValue([]);
  mocks.saves.createCost.mockResolvedValue("ok");
  mocks.saves.updateCost.mockResolvedValue({ ok: true, oldPhoto: null });
  mocks.saves.deleteCost.mockResolvedValue(true);
  mocks.saves.restoreCost.mockResolvedValue(true);
  mocks.payments.getPayPageForMember.mockResolvedValue({
    currency: "PHP",
    from: { spotId: "a", ...person, isYou: true },
    to: { spotId: "b", ...person, name: "Ana", isYou: false },
    amount: 90000,
    canRecord: true,
    receiver: { reason: "none" },
  });
  mocks.payments.recordPayment.mockResolvedValue("ok");
  mocks.payments.deletePayment.mockResolvedValue({ receiptPath: null });
  mocks.bookings.createBooking.mockResolvedValue("booking-1");
  mocks.bookings.updateBooking.mockResolvedValue(true);
  mocks.bookings.deleteBooking.mockResolvedValue(true);
  mocks.schedule.addIdeaToSchedule.mockResolvedValue("item-1");
  mocks.schedule.addNewItem.mockResolvedValue("item-1");
  mocks.schedule.getScheduleItemForMember.mockResolvedValue({ id: "item-1", ideaId: null, fromIdea: false, day: "2027-05-08" });
  mocks.schedule.moveScheduleItem.mockResolvedValue(true);
  mocks.schedule.removeScheduleItem.mockResolvedValue(true);
  mocks.schedule.setScheduleItemDay.mockResolvedValue(true);
  mocks.ideas.createIdea.mockResolvedValue("idea-1");
  mocks.ideas.updateIdea.mockResolvedValue(true);
  mocks.ideas.deleteIdea.mockResolvedValue(true);
  mocks.ideas.approveIdea.mockResolvedValue(true);
  mocks.ideas.unapproveIdea.mockResolvedValue(true);
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2027-01-01T12:00:00Z")); // before the trip, so its plan is open
  vi.spyOn(console, "error").mockImplementation(() => {});
  waiting = [];
  mocks.after.mockImplementation((callback: () => unknown) => void waiting.push(callback));
  mocks.sendNotifications.mockResolvedValue(undefined);
  everythingWorks();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe.each(saves)("$name", ({ run, end, event, quiet }) => {
  it("tells people once, and only after the answer has gone out", async () => {
    expect(await endOf(run)).toEqual(end);
    expect(mocks.sendNotifications).not.toHaveBeenCalled();
    expect(await afterTheAnswer()).toEqual([event]);
  });

  it("ends the same when telling people fails", async () => {
    mocks.sendNotifications.mockRejectedValue(new Error("push is down"));
    expect(await endOf(run)).toEqual(end);
    expect(await afterTheAnswer()).toEqual([event]); // tried, and the failure went nowhere

    const tries = mocks.after.mock.calls.length;
    mocks.after.mockImplementation(() => {
      throw new Error("outside a request");
    });
    expect(await endOf(run)).toEqual(end);
    expect(mocks.after.mock.calls.length).toBe(tries + 1);
  });

  // The normal save at the end shows that the silence before it was a choice.
  it.each(quiet)("tells nobody about %s, while the normal save does", async (_, runQuiet, refuse) => {
    refuse?.();
    await endOf(runQuiet);
    expect(await afterTheAnswer()).toEqual([]);
    everythingWorks();
    await endOf(run);
    expect(await afterTheAnswer()).toEqual([event]);
  });
});
