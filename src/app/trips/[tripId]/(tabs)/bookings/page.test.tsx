import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import BookingsPage from "./page";

const mocks = vi.hoisted(() => ({
  getCurrentUserForPage: vi.fn(),
  getTripForMember: vi.fn(),
  listBookingsForMember: vi.fn(),
  listScheduleForMember: vi.fn(),
  notFound: vi.fn(() => {
    throw new Error("not-found");
  }),
}));

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({ notFound: mocks.notFound }));
vi.mock("@/lib/current-user", () => ({ getCurrentUserForPage: mocks.getCurrentUserForPage }));
vi.mock("@/lib/trips", () => ({ getTripForMember: mocks.getTripForMember }));
vi.mock("@/lib/bookings", () => ({ listBookingsForMember: mocks.listBookingsForMember }));
vi.mock("@/lib/schedule", () => ({ listScheduleForMember: mocks.listScheduleForMember }));

type ContentProps = { params: Promise<{ tripId: string }> };

// The page keeps its work in a component inside Suspense, so run that component directly.
async function render() {
  const page = BookingsPage({
    params: Promise.resolve({ tripId: "trip-1" }),
  } as Parameters<typeof BookingsPage>[0]) as ReactElement<{ children: ReactElement<ContentProps> }>;
  const content = page.props.children;
  const run = content.type as (props: ContentProps) => Promise<ReactElement>;
  return renderToStaticMarkup(await run(content.props));
}

const trip = {
  id: "trip-1",
  ownerId: "owner",
  currency: "PHP",
  startDate: "2027-05-08",
  endDate: "2027-05-11",
  timeZone: "Asia/Ho_Chi_Minh",
};

beforeEach(() => {
  vi.clearAllMocks();
  // Before the trip ends, so it is running unless a test says so.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2027-01-01T12:00:00Z"));
  mocks.getCurrentUserForPage.mockResolvedValue({ id: "u1", name: "Maya", image: null });
  mocks.getTripForMember.mockResolvedValue(trip);
  mocks.listBookingsForMember.mockResolvedValue([]);
  mocks.listScheduleForMember.mockResolvedValue([]);
});

afterEach(() => {
  vi.useRealTimers();
});

// The trip layout's check does not protect this page, so the page must check for itself (P8).
describe("Bookings tab", () => {
  it("shows not found to someone who is not in the trip, and lists nothing", async () => {
    mocks.getTripForMember.mockResolvedValue(null);
    await expect(render()).rejects.toThrow("not-found");
    expect(mocks.getTripForMember).toHaveBeenCalledWith("trip-1", "u1");
    expect(mocks.listBookingsForMember).not.toHaveBeenCalled();
  });

  it("shows a member the tab", async () => {
    const html = await render();
    expect(html).toContain("No bookings yet");
    expect(html).toContain('href="/trips/trip-1/bookings/new"');
  });

  it("shows the estimate per person, labelled as the plan and not what was paid", async () => {
    mocks.listScheduleForMember.mockResolvedValue([
      { ideaId: "i1", costPerPerson: 1500, costCurrency: "PHP" },
      { ideaId: "i2", costPerPerson: 700, costCurrency: "PHP" },
      { ideaId: "i3", costPerPerson: null, costCurrency: null },
    ]);
    const text = (await render()).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
    expect(mocks.listScheduleForMember).toHaveBeenCalledWith("trip-1", "u1");
    expect(text).toContain("Estimated trip cost ~₱2,200 per person");
    expect(text).toContain("₱2,200 from 2 schedule items");
    expect(text).toContain("This is the plan. Costs shows what was actually paid.");
    expect(text).toContain("1 thing on the plan has no price yet.");
  });

  it("shows no estimate when nothing on the plan has a price", async () => {
    mocks.listScheduleForMember.mockResolvedValue([{ ideaId: "i1", costPerPerson: null, costCurrency: null }]);
    const html = await render();
    expect(html).toContain("No bookings yet");
    expect(html).not.toContain("Estimated trip cost");
  });
});

describe("Bookings tab of a trip that is over", () => {
  const LOCK_NOTE = "This trip is over, so the plan can&#x27;t be changed. You can still add and edit costs.";
  const stay = {
    id: "booking-1",
    kind: "stay",
    name: "Lagoon View Cottages",
    link: null,
    address: null,
    checkIn: { day: "2027-05-08", time: null },
    checkOut: { day: "2027-05-09", time: null },
    nights: 1,
    reference: null,
    notes: null,
    pricePerPerson: null,
    priceCurrency: null,
    updatedBy: "Maya",
    createdAt: new Date("2027-01-01T00:00:00Z"),
    logged: null,
  };

  beforeEach(() => {
    // Midnight in Ho Chi Minh City after the last day; still May 11 in UTC.
    vi.setSystemTime(new Date("2027-05-11T17:00:00Z"));
  });

  it("keeps the links to costs and offers no way to add or edit a booking", async () => {
    const logged = { costId: "cost-9", amount: 520000, currency: "PHP", paidBy: { firstName: "Migs", isYou: false } };
    mocks.listBookingsForMember.mockResolvedValue([stay, { ...stay, id: "booking-2", logged }]);
    const html = await render();
    expect(html).toContain(LOCK_NOTE);
    expect(html).toContain('href="/trips/trip-1/costs/new?booking=booking-1"');
    expect(html).toContain('href="/trips/trip-1/costs/cost-9"');
    expect(html).not.toContain('href="/trips/trip-1/bookings/');
  });

  it("says nobody added a booking, without offering to add one", async () => {
    const html = await render();
    expect(html).toContain(LOCK_NOTE);
    expect(html).toContain("Nobody added a flight or stay to this trip.");
    expect(html).not.toContain('href="/trips/trip-1/bookings/');
  });
});
