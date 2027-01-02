import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import * as actions from "./actions";
import { createTripAction, deleteTripAction, extendTripAction, leaveTripAction, updateTripAction } from "./actions";
import TripsPage from "./page";
import { emptyTripValues } from "@/lib/trip-form-state";

const mocks = vi.hoisted(() => ({
  getCurrentUser: vi.fn(),
  getCurrentUserForPage: vi.fn(),
  listMyTrips: vi.fn(),
  createTrip: vi.fn(),
  updateTripForMember: vi.fn(),
  extendFinishedTrip: vi.fn(),
  getTripForMember: vi.fn(),
  deleteTripForOwner: vi.fn(),
  leaveTrip: vi.fn(),
  revalidatePath: vi.fn(),
  redirect: vi.fn((url: string) => {
    throw new Error(`redirect:${url}`);
  }),
  phoneCookies: new Map<string, SetCookie>(),
}));

type SetCookie = { name: string; value: string; maxAge?: number; expires?: Date | number; path?: string };

vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => mocks.phoneCookies.get(name),
    has: (name: string) => mocks.phoneCookies.has(name),
    set: (...given: [SetCookie] | [string, string, Partial<SetCookie>?]) => {
      const cookie = given.length === 1 ? given[0] : { ...given[2], name: given[0], value: given[1] };
      mocks.phoneCookies.set(cookie.name, cookie);
    },
  }),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/app/actions", () => ({ signOut: vi.fn() }));
// The real card draws nothing on the server: only the browser knows whether it can be installed.
vi.mock("@/components/install-card", () => ({ InstallCard: () => "The install card" }));
vi.mock("@/lib/current-user", () => ({
  getCurrentUser: mocks.getCurrentUser,
  getCurrentUserForPage: mocks.getCurrentUserForPage,
}));
vi.mock("@/lib/trips", () => ({
  listMyTrips: mocks.listMyTrips,
  createTrip: mocks.createTrip,
  updateTripForMember: mocks.updateTripForMember,
  extendFinishedTrip: mocks.extendFinishedTrip,
  getTripForMember: mocks.getTripForMember,
  deleteTripForOwner: mocks.deleteTripForOwner,
  leaveTrip: mocks.leaveTrip,
}));

const initial = { errors: {}, values: emptyTripValues };

const good = {
  name: "Hội An long weekend",
  startDate: "2027-03-12",
  endDate: "2027-03-15",
  timeZone: "Asia/Ho_Chi_Minh",
  currency: "VND",
  destination: "Đà Nẵng, Việt Nam",
};

function formWith(fields: Record<string, string>) {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) form.set(key, value);
  return form;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.redirect.mockImplementation((url: string) => {
    throw new Error(`redirect:${url}`);
  });
  mocks.getCurrentUser.mockResolvedValue({ id: "u1", name: "Maya", image: null });
  mocks.createTrip.mockResolvedValue("trip-1");
  mocks.updateTripForMember.mockResolvedValue("ok");
});

describe("createTripAction", () => {
  it("saves nothing when signed out", async () => {
    mocks.getCurrentUser.mockRejectedValue(new Error("redirect:/"));
    await expect(createTripAction(initial, formWith(good))).rejects.toThrow("redirect:/");
    expect(mocks.createTrip).not.toHaveBeenCalled();
  });

  it("saves nothing for invalid input and gives back what was typed", async () => {
    const typed = { ...good, name: "   ", endDate: "2027-03-01" };
    const state = await createTripAction(initial, formWith(typed));
    expect(state.errors.name).toBe("Please enter a trip name.");
    expect(state.errors.endDate).toBe("The day you're back can't be before the day you leave.");
    expect(state.values).toEqual(typed);
    expect(mocks.createTrip).not.toHaveBeenCalled();
    expect(mocks.redirect).not.toHaveBeenCalled();
  });

  it("creates the trip for the signed-in person and goes to it", async () => {
    await expect(createTripAction(initial, formWith(good))).rejects.toThrow(
      "redirect:/trips/trip-1/schedule",
    );
    expect(mocks.createTrip).toHaveBeenCalledWith("u1", good);
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/trips");
  });

  it("ignores extra form fields such as ownerId", async () => {
    const form = formWith({ ...good, ownerId: "someone-else", id: "chosen-id" });
    await expect(createTripAction(initial, form)).rejects.toThrow("redirect:");
    expect(mocks.createTrip).toHaveBeenCalledWith("u1", good);
  });

  it("shows a plain message and keeps the values when saving fails", async () => {
    mocks.createTrip.mockRejectedValue(new Error("database down"));
    const state = await createTripAction(initial, formWith(good));
    expect(state.errors.form).toBe("Couldn't save the trip. Please try again.");
    expect(state.values).toEqual(good);
    expect(mocks.redirect).not.toHaveBeenCalled();
  });
});

describe("updateTripAction", () => {
  it("saves nothing when signed out", async () => {
    mocks.getCurrentUser.mockRejectedValue(new Error("redirect:/"));
    await expect(
      updateTripAction(initial, formWith({ ...good, tripId: "trip-1" })),
    ).rejects.toThrow("redirect:/");
    expect(mocks.updateTripForMember).not.toHaveBeenCalled();
  });

  it("saves nothing for invalid input and gives back what was typed", async () => {
    const typed = { ...good, startDate: "2027-02-30" };
    const state = await updateTripAction(initial, formWith({ ...typed, tripId: "trip-1" }));
    expect(state.errors.startDate).toBeDefined();
    expect(state.values).toEqual(typed);
    expect(mocks.updateTripForMember).not.toHaveBeenCalled();
  });

  it("updates through the privacy layer as the signed-in person and goes to the trip", async () => {
    await expect(
      updateTripAction(initial, formWith({ ...good, tripId: "trip-1" })),
    ).rejects.toThrow("redirect:/trips/trip-1/schedule");
    expect(mocks.updateTripForMember).toHaveBeenCalledWith("trip-1", "u1", good);
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/trips/trip-1", "layout");
  });

  it("changes nothing for a non-member and says the trip was not found", async () => {
    mocks.updateTripForMember.mockResolvedValue("not-found");
    const state = await updateTripAction(initial, formWith({ ...good, tripId: "someone-elses" }));
    expect(state.errors.form).toBe("We couldn't find that trip.");
    expect(state.values).toEqual(good);
    expect(mocks.redirect).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("refuses a currency change once the trip has costs and keeps what was typed", async () => {
    mocks.updateTripForMember.mockResolvedValue("currency-locked");
    const state = await updateTripAction(initial, formWith({ ...good, tripId: "trip-1" }));
    expect(state.errors.currency).toBe("Can't change once costs are logged.");
    expect(state.errors.form).toBeUndefined();
    expect(state.values).toEqual(good);
    expect(mocks.redirect).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("changes nothing on a trip that is over, and redraws the edit address, now Trip settings", async () => {
    mocks.updateTripForMember.mockResolvedValue("over");
    await expect(
      updateTripAction(initial, formWith({ ...good, tripId: "trip-1" })),
    ).rejects.toThrow("redirect:/trips/trip-1/edit");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/trips/trip-1", "layout");
  });

  it("does not even try to save without a trip id", async () => {
    const state = await updateTripAction(initial, formWith(good));
    expect(state.errors.form).toBe("We couldn't find that trip.");
    expect(mocks.updateTripForMember).not.toHaveBeenCalled();
  });

  it("ignores extra form fields such as ownerId", async () => {
    const form = formWith({ ...good, tripId: "trip-1", ownerId: "someone-else" });
    await expect(updateTripAction(initial, form)).rejects.toThrow("redirect:");
    expect(mocks.updateTripForMember).toHaveBeenCalledWith("trip-1", "u1", good);
  });

  it("clears the destination when the box is emptied on edit", async () => {
    const form = formWith({ ...good, destination: "", tripId: "trip-1" });
    await expect(updateTripAction(initial, form)).rejects.toThrow("redirect:/trips/trip-1/schedule");
    expect(mocks.updateTripForMember).toHaveBeenCalledWith("trip-1", "u1", {
      ...good,
      destination: null,
    });
  });

  it("saves nothing when the destination is too long, and keeps what was typed", async () => {
    const typed = { ...good, destination: "x".repeat(61), tripId: "trip-1" };
    const state = await updateTripAction(initial, formWith(typed));
    expect(state.errors.destination).toBe("Keep it to 60 characters or fewer.");
    expect(state.values.destination).toBe("x".repeat(61));
    expect(mocks.updateTripForMember).not.toHaveBeenCalled();
  });
});

describe("extendTripAction", () => {
  const before = { value: "2027-03-15" };
  const finished = { id: "trip-1", ownerId: "u1", endDate: "2027-03-15", timeZone: "Asia/Manila" };
  const form = (endDate: string) => formWith({ tripId: "trip-1", endDate });

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2027-03-20T04:00:00Z"));
    mocks.extendFinishedTrip.mockResolvedValue(false);
    mocks.getTripForMember.mockResolvedValue(finished);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("moves the last day as the signed-in person and goes to the Schedule", async () => {
    mocks.extendFinishedTrip.mockResolvedValue(true);
    await expect(extendTripAction(before, form("2027-03-20"))).rejects.toThrow("redirect:/trips/trip-1/schedule");
    expect(mocks.extendFinishedTrip).toHaveBeenCalledWith("trip-1", "u1", "2027-03-20");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/trips");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/trips/trip-1", "layout");
  });

  it.each(["2027-03-14", "2027-03-15"])("asks for a later day and keeps the one picked (%s)", async (day) => {
    await expect(extendTripAction(before, form(day))).resolves.toEqual({
      error: "Pick a day after Mar 15, 2027.",
      value: day,
    });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it.each([
    ["the trip isn't over anymore", { ...finished, endDate: "2027-03-20" }],
    ["the person no longer owns it", { ...finished, ownerId: "u2" }],
    ["the person isn't in the trip", null],
  ])("redraws the edit address when %s", async (_label, trip) => {
    mocks.getTripForMember.mockResolvedValue(trip);
    await expect(extendTripAction(before, form("2027-03-14"))).rejects.toThrow("redirect:/trips/trip-1/edit");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/trips/trip-1", "layout");
  });
});

describe("destination on create", () => {
  it("is optional: a trip without one is created with none", async () => {
    const { destination: _unused, ...withoutDestination } = good;
    void _unused;
    await expect(createTripAction(initial, formWith(withoutDestination))).rejects.toThrow(
      "redirect:/trips/trip-1/schedule",
    );
    expect(mocks.createTrip).toHaveBeenCalledWith("u1", { ...withoutDestination, destination: null });
  });

  it("keeps the accents in the destination exactly", async () => {
    await expect(createTripAction(initial, formWith(good))).rejects.toThrow("redirect:");
    expect(mocks.createTrip.mock.calls[0][1].destination).toBe("Đà Nẵng, Việt Nam");
  });
});

describe("deleteTripAction", () => {
  const none = {};

  beforeEach(() => {
    mocks.deleteTripForOwner.mockResolvedValue(true);
  });

  it("deletes nothing when signed out", async () => {
    mocks.getCurrentUser.mockRejectedValue(new Error("redirect:/"));
    await expect(deleteTripAction(none, formWith({ tripId: "trip-1" }))).rejects.toThrow(
      "redirect:/",
    );
    expect(mocks.deleteTripForOwner).not.toHaveBeenCalled();
  });

  it.each([
    ["missing", {}],
    ["empty", { tripId: "" }],
  ])("deletes nothing when the trip id is %s", async (_label, fields) => {
    await expect(deleteTripAction(none, formWith(fields))).rejects.toThrow("redirect:/trips");
    expect(mocks.deleteTripForOwner).not.toHaveBeenCalled();
  });

  it("deletes as the signed-in person and goes to My trips", async () => {
    await expect(deleteTripAction(none, formWith({ tripId: "trip-1" }))).rejects.toThrow(
      "redirect:/trips",
    );
    expect(mocks.deleteTripForOwner).toHaveBeenCalledWith("trip-1", "u1");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/trips");
  });

  it("ignores extra form fields such as userId and ownerId", async () => {
    const form = formWith({ tripId: "trip-1", userId: "the-owner", ownerId: "the-owner" });
    await expect(deleteTripAction(none, form)).rejects.toThrow("redirect:/trips");
    expect(mocks.deleteTripForOwner).toHaveBeenCalledWith("trip-1", "u1");
  });

  it("ends in the same place when nothing was deleted (a member, a stranger or a repeat)", async () => {
    mocks.deleteTripForOwner.mockResolvedValue(false);
    await expect(deleteTripAction(none, formWith({ tripId: "someone-elses" }))).rejects.toThrow(
      "redirect:/trips",
    );
  });

  it("shows a plain message and stays on the page when the delete fails", async () => {
    mocks.deleteTripForOwner.mockRejectedValue(new Error("database down"));
    await expect(deleteTripAction(none, formWith({ tripId: "trip-1" }))).resolves.toEqual({
      error: "Couldn't delete the trip. Please try again.",
    });
    expect(mocks.redirect).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });
});

describe("leaveTripAction", () => {
  const none = {};

  beforeEach(() => {
    mocks.leaveTrip.mockResolvedValue("ok");
  });

  it("changes nothing when signed out", async () => {
    mocks.getCurrentUser.mockRejectedValue(new Error("redirect:/"));
    await expect(leaveTripAction(none, formWith({ tripId: "trip-1" }))).rejects.toThrow("redirect:/");
    expect(mocks.leaveTrip).not.toHaveBeenCalled();
  });

  it("goes to My trips without leaving anything when the trip id is missing", async () => {
    await expect(leaveTripAction(none, formWith({}))).rejects.toThrow("redirect:/trips");
    expect(mocks.leaveTrip).not.toHaveBeenCalled();
  });

  it("leaves as the signed-in person, ignores extra fields, and goes to My trips", async () => {
    const form = formWith({ tripId: "trip-1", userId: "someone-else" });
    await expect(leaveTripAction(none, form)).rejects.toThrow("redirect:/trips");
    expect(mocks.leaveTrip).toHaveBeenCalledWith("trip-1", "u1");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/trips");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/trips/trip-1", "layout");
  });

  it("sends the owner back to Edit trip without refreshing anything", async () => {
    mocks.leaveTrip.mockResolvedValue("owner");
    await expect(leaveTripAction(none, formWith({ tripId: "trip-1" }))).rejects.toThrow(
      "redirect:/trips/trip-1/edit",
    );
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("sends a stranger or a repeat to My trips", async () => {
    mocks.leaveTrip.mockResolvedValue("not-found");
    await expect(leaveTripAction(none, formWith({ tripId: "trip-1" }))).rejects.toThrow("redirect:/trips");
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("shows an error when it throws, and does not redirect", async () => {
    mocks.leaveTrip.mockRejectedValue(new Error("db down"));
    await expect(leaveTripAction(none, formWith({ tripId: "trip-1" }))).resolves.toEqual({
      error: "Couldn't leave the trip. Please try again.",
    });
    expect(mocks.redirect).not.toHaveBeenCalled();
  });
});

describe("closeInstallCardAction", () => {
  const trip = { ...good, id: "trip-1", members: [], myBalance: null };

  // My trips keeps its data in a component inside Suspense, so run that component directly.
  async function showsCard() {
    const content = (TripsPage() as ReactElement<{ children: ReactElement }>).props.children;
    const html = renderToStaticMarkup(await (content.type as () => Promise<ReactElement>)());
    return html.includes("The install card");
  }

  beforeEach(() => {
    mocks.phoneCookies.clear();
    mocks.getCurrentUserForPage.mockResolvedValue({ id: "u1", name: "Maya", image: null });
    mocks.listMyTrips.mockResolvedValue([trip]);
  });

  it("keeps the card off My trips on that phone for at least 180 days", async () => {
    expect(actions).toHaveProperty("closeInstallCardAction", expect.any(Function));
    expect(await showsCard()).toBe(true);

    await actions.closeInstallCardAction();
    expect(await showsCard()).toBe(false);

    const kept = [...mocks.phoneCookies.values()];
    expect(kept).toHaveLength(1);
    const [{ maxAge, expires, path }] = kept;
    const seconds = maxAge ?? (Number(expires) - Date.now()) / 1000;
    expect(seconds).toBeGreaterThanOrEqual(180 * 24 * 60 * 60);
    // Without a path that covers My trips, the browser would not send it there.
    expect(["/", "/trips"]).toContain(path);
  });
});
