import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createBookingAction, deleteBookingAction, updateBookingAction } from "./actions";
import { emptyBookingValues } from "@/lib/booking-form-state";

const mocks = vi.hoisted(() => ({
  getCurrentUser: vi.fn(),
  getTripForMember: vi.fn(),
  createBooking: vi.fn(),
  updateBooking: vi.fn(),
  deleteBooking: vi.fn(),
  revalidatePath: vi.fn(),
  redirect: vi.fn((url: string) => {
    throw new Error(`redirect:${url}`);
  }),
}));

vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("@/lib/current-user", () => ({ getCurrentUser: mocks.getCurrentUser }));
vi.mock("@/lib/trips", () => ({ getTripForMember: mocks.getTripForMember }));
vi.mock("@/lib/bookings", () => ({
  createBooking: mocks.createBooking,
  updateBooking: mocks.updateBooking,
  deleteBooking: mocks.deleteBooking,
}));

const OVER = "This trip is over, so the plan can't be changed.";
const initial = { errors: {}, values: emptyBookingValues };

const trip = { id: "trip-1", startDate: "2027-05-08", endDate: "2027-05-12", timeZone: "Asia/Ho_Chi_Minh" };
const finishedTrip = { ...trip, startDate: "2026-12-20", endDate: "2026-12-30" };

const typed = {
  ...emptyBookingValues,
  kind: "stay",
  name: "Maison Lê",
  startDay: "2027-05-08",
  endDay: "2027-05-10",
};
const ids = { tripId: "trip-1", bookingId: "booking-1" };

function formWith(fields: Record<string, string>) {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) form.set(key, value);
  return form;
}

const add = () => createBookingAction(initial, formWith({ ...typed, tripId: "trip-1" }));
const edit = () => updateBookingAction(initial, formWith({ ...typed, ...ids }));
const remove = () => deleteBookingAction({}, formWith(ids));
const keepsTyped = { errors: { form: OVER }, values: typed };

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2027-01-01T12:00:00Z"));
  mocks.getCurrentUser.mockResolvedValue({ id: "u1", name: "Maya", image: null });
  // The database refuses every change here; each test says why.
  mocks.createBooking.mockResolvedValue(null);
  mocks.updateBooking.mockResolvedValue(false);
  mocks.deleteBooking.mockResolvedValue(false);
});

afterEach(() => {
  vi.useRealTimers();
});

// Each answer comes back before anything is redrawn, so the page keeps what was typed.
describe("booking actions on a trip that is over", () => {
  it.each([
    ["adding, on days that left the trip when its dates changed", add, keepsTyped],
    ["editing, on days that left the trip when its dates changed", edit, keepsTyped],
    ["deleting", remove, { error: OVER }],
  ])("tell a member so when %s, and send a stranger to the list as before", async (_label, run, answer) => {
    mocks.getTripForMember.mockResolvedValue(finishedTrip);
    await expect(run()).resolves.toEqual(answer);
    expect(mocks.revalidatePath).not.toHaveBeenCalled();

    mocks.getTripForMember.mockResolvedValue(null);
    await expect(run()).rejects.toThrow(/^redirect:\/trips\/trip-1\/bookings$/);
  });

  it.each([
    ["adding", add],
    ["editing", edit],
  ])("say so when the trip ended just before the save, %s", async (_label, run) => {
    mocks.getTripForMember.mockResolvedValueOnce(trip).mockResolvedValue(finishedTrip);
    await expect(run()).resolves.toEqual(keepsTyped);
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });
});
