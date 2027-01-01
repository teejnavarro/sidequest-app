import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AddBookingPage from "./new/page";
import EditBookingPage from "./[bookingId]/edit/page";
import DeleteBookingPage from "./[bookingId]/delete/page";

const mocks = vi.hoisted(() => ({
  getCurrentUserForPage: vi.fn(),
  getTripForMember: vi.fn(),
  getBookingForMember: vi.fn(),
  notFound: vi.fn(() => {
    throw new Error("not-found");
  }),
}));

vi.mock("next/navigation", () => ({ notFound: mocks.notFound }));
vi.mock("@/lib/current-user", () => ({ getCurrentUserForPage: mocks.getCurrentUserForPage }));
vi.mock("@/lib/trips", () => ({ getTripForMember: mocks.getTripForMember }));
vi.mock("@/lib/bookings", () => ({ getBookingForMember: mocks.getBookingForMember }));
// The forms are client components holding server actions; the pages' checks are what matter here.
vi.mock("@/components/booking-form", () => ({ BookingForm: () => <pre data-form /> }));
vi.mock("./[bookingId]/delete/delete-form", () => ({ DeleteBookingForm: () => <pre data-delete /> }));

type Props = {
  params: Promise<{ tripId: string; bookingId?: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

// Each page keeps its work in a component inside Suspense, so run that component directly.
async function run(page: (props: never) => unknown, bookingId?: string) {
  const element = (page as (props: Props) => ReactElement<{ children: ReactElement<Props> }>)({
    params: Promise.resolve({ tripId: "trip-1", bookingId }),
    searchParams: Promise.resolve({}),
  });
  const content = element.props.children;
  const render = content.type as (props: Props) => Promise<ReactElement>;
  return renderToStaticMarkup(await render(content.props));
}

const trip = {
  id: "trip-1",
  name: "Siargao",
  startDate: "2027-03-12",
  endDate: "2027-03-15",
  timeZone: "Asia/Manila",
  currency: "PHP",
  ownerId: "owner",
};

const stay = {
  id: "booking-1",
  kind: "stay",
  name: "Lagoon View Cottages",
  link: null,
  address: null,
  checkIn: { day: "2027-03-12", time: null },
  checkOut: { day: "2027-03-15", time: null },
  nights: 3,
  reference: null,
  notes: null,
  pricePerPerson: null,
  priceCurrency: null,
  updatedBy: "Maya",
  createdAt: new Date("2027-01-01T00:00:00Z"),
};

beforeEach(() => {
  vi.clearAllMocks();
  // Before the trip ends: these pages are for a running trip.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2027-01-01T12:00:00Z"));
  mocks.getCurrentUserForPage.mockResolvedValue({ id: "u1", name: "Maya", image: null });
  mocks.getTripForMember.mockResolvedValue(trip);
  mocks.getBookingForMember.mockResolvedValue(stay);
});

afterEach(() => {
  vi.useRealTimers();
});

// These pages sit outside the trip layout, so each must check for itself (P8).
describe("Add a booking page", () => {
  it("shows not found to someone who is not in the trip", async () => {
    mocks.getTripForMember.mockResolvedValue(null);
    await expect(run(AddBookingPage)).rejects.toThrow("not-found");
    expect(mocks.getTripForMember).toHaveBeenCalledWith("trip-1", "u1");
  });

  it("gives a member the form", async () => {
    const html = await run(AddBookingPage);
    expect(html).toContain(">Add a booking</h1>");
    expect(html).toContain("data-form");
  });
});

describe.each([
  ["Edit booking", EditBookingPage, "data-form"],
  ["Delete booking", DeleteBookingPage, "data-delete"],
])("%s page", (title, page, form) => {
  it("shows not found to someone who is not in the trip", async () => {
    mocks.getTripForMember.mockResolvedValue(null);
    await expect(run(page, "booking-1")).rejects.toThrow("not-found");
    expect(mocks.getTripForMember).toHaveBeenCalledWith("trip-1", "u1");
  });

  it("shows not found when the booking is not found for this person in this trip", async () => {
    mocks.getBookingForMember.mockResolvedValue(null);
    await expect(run(page, "booking-1")).rejects.toThrow("not-found");
    expect(mocks.getBookingForMember).toHaveBeenCalledWith("trip-1", "booking-1", "u1");
  });

  it("gives a member the page", async () => {
    const html = await run(page, "booking-1");
    expect(html).toContain(`>${title}</h1>`);
    expect(html).toContain(form);
  });
});
