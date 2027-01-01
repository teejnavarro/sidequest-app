import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import EditTripPage from "./page";

const mocks = vi.hoisted(() => ({
  getCurrentUserForPage: vi.fn(),
  getTripForMember: vi.fn(),
  listTripMembers: vi.fn(),
  countCostsForTrip: vi.fn(),
  notFound: vi.fn(() => {
    throw new Error("not-found");
  }),
}));

vi.mock("next/navigation", () => ({ notFound: mocks.notFound }));
vi.mock("@/lib/current-user", () => ({ getCurrentUserForPage: mocks.getCurrentUserForPage }));
vi.mock("@/lib/trips", () => ({
  getTripForMember: mocks.getTripForMember,
  listTripMembers: mocks.listTripMembers,
}));
vi.mock("@/lib/costs", () => ({ countCostsForTrip: mocks.countCostsForTrip }));
vi.mock("@/app/trips/actions", () => ({ extendTripAction: vi.fn() }));
vi.mock("@/components/trip-form", () => ({ TripForm: () => <pre data-form /> }));

// The page is a tree of React elements, which can point back at themselves (a link
// holds its owner), so print it with the repeats left out.
function show(node: unknown): string {
  const seen = new WeakSet<object>();
  return JSON.stringify(node, (_key, value) => {
    if (typeof value === "object" && value !== null) {
      if (seen.has(value)) return undefined;
      seen.add(value);
    }
    return value;
  });
}

const props = {
  params: Promise.resolve({ tripId: "trip-1" }),
} as Parameters<typeof EditTripPage>[0];

// The page keeps its data in a component inside Suspense, so run that component directly.
async function renderContent() {
  const page = EditTripPage(props) as ReactElement<{ children: ReactElement<{ params: Promise<{ tripId: string }> }> }>;
  const content = page.props.children;
  const render = content.type as (props: typeof content.props) => Promise<ReactElement>;
  return render(content.props);
}

beforeEach(() => {
  vi.clearAllMocks();
  // Before the trips here end, so they are running unless a test says so.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2027-01-01T12:00:00Z"));
  mocks.getCurrentUserForPage.mockResolvedValue({ id: "u1", name: "Maya", image: null });
  mocks.listTripMembers.mockResolvedValue([]);
  mocks.countCostsForTrip.mockResolvedValue({ total: 0, trashed: 0 });
});

afterEach(() => {
  vi.useRealTimers();
});

// The layout's check does not protect this page, so the page must check for itself.
describe("EditTripPage", () => {
  it("shows not found to someone who is not a member", async () => {
    mocks.getTripForMember.mockResolvedValue(null);
    await expect(renderContent()).rejects.toThrow("not-found");
    expect(mocks.getTripForMember).toHaveBeenCalledWith("trip-1", "u1");
  });

  it("sends a signed-out visitor away before looking up the trip", async () => {
    mocks.getCurrentUserForPage.mockRejectedValue(new Error("redirect:/"));
    await expect(renderContent()).rejects.toThrow("redirect:/");
    expect(mocks.getTripForMember).not.toHaveBeenCalled();
  });

  it("gives a member the form with the trip's current details", async () => {
    mocks.getTripForMember.mockResolvedValue({
      id: "trip-1",
      name: "Hội An long weekend",
      startDate: "2027-03-12",
      endDate: "2027-03-15",
      timeZone: "Asia/Ho_Chi_Minh",
      currency: "VND",
      ownerId: "u1",
      ownerName: "Maya",
      ownerImage: null,
    });
    const page = await renderContent();
    expect(show(page)).toContain("Hội An long weekend");
  });
});

describe("EditTripPage currency lock", () => {
  const trip = {
    id: "trip-1",
    name: "Hội An long weekend",
    startDate: "2027-03-12",
    endDate: "2027-03-15",
    timeZone: "Asia/Ho_Chi_Minh",
    currency: "VND",
    destination: null,
    ownerId: "u1",
    ownerName: "Someone",
    ownerImage: null,
  };

  it("passes currencyLocked false while the trip has no costs, and true once it has", async () => {
    mocks.getTripForMember.mockResolvedValue(trip);
    expect(show(await renderContent())).toContain('"currencyLocked":false');
    expect(mocks.countCostsForTrip).toHaveBeenCalledWith("trip-1", "u1");
    mocks.countCostsForTrip.mockResolvedValue({ total: 3, trashed: 0 });
    expect(show(await renderContent())).toContain('"currencyLocked":true');
  });
});

describe("EditTripPage delete link", () => {
  const trip = (ownerId: string) => ({
    id: "trip-1",
    name: "Hội An long weekend",
    startDate: "2027-03-12",
    endDate: "2027-03-15",
    timeZone: "Asia/Ho_Chi_Minh",
    currency: "VND",
    destination: null,
    ownerId,
    ownerName: "Someone",
    ownerImage: null,
  });

  it("shows the Delete trip link to the owner", async () => {
    mocks.getTripForMember.mockResolvedValue(trip("u1"));
    const page = show(await renderContent());
    expect(page).toContain("/trips/trip-1/delete");
    expect(page).toContain('/trips/trip-1/schedule'); // back link goes straight to the trip's first tab
    expect(page).toContain("Delete trip");
  });

  it("shows no Delete trip link to a member who is not the owner", async () => {
    mocks.getTripForMember.mockResolvedValue(trip("someone-else"));
    const page = show(await renderContent());
    expect(page).not.toContain("/delete");
    expect(page).not.toContain("Delete trip");
  });
});

describe("EditTripPage leaving (SQ-006)", () => {
  const trip = (ownerId: string) => ({
    id: "trip-1",
    name: "Hội An long weekend",
    startDate: "2027-03-12",
    endDate: "2027-03-15",
    timeZone: "Asia/Ho_Chi_Minh",
    currency: "VND",
    destination: null,
    ownerId,
    ownerName: "Someone",
    ownerImage: null,
  });
  const person = (id: string) => ({ id, spotId: `s-${id}`, name: id, image: null, isGuest: false });
  const guest = { id: "g1", spotId: "g1", name: "Lito", image: null, isGuest: true };

  it("shows a red Leave trip link to a member who is not the owner", async () => {
    mocks.getTripForMember.mockResolvedValue(trip("someone-else"));
    const page = show(await renderContent());
    expect(page).toContain("/trips/trip-1/leave");
    expect(page).toContain("Leave trip");
    expect(page).toContain("text-owe");
    expect(mocks.listTripMembers).not.toHaveBeenCalled();
  });

  it("shows the owner no Leave trip link, and the make-someone-else-owner line when another person is in", async () => {
    mocks.getTripForMember.mockResolvedValue(trip("u1"));
    mocks.listTripMembers.mockResolvedValue([person("u1"), person("u2")]);
    const page = show(await renderContent());
    expect(page).not.toContain("/leave");
    expect(page).toContain("To leave, make someone else the owner first. You can do that on");
    expect(page).toContain("/trips/trip-1/invite#people");
    expect(page).toContain("Delete trip");
  });

  it("leaves out that line when the owner is alone or only guests are in", async () => {
    mocks.getTripForMember.mockResolvedValue(trip("u1"));
    mocks.listTripMembers.mockResolvedValue([person("u1"), guest]);
    expect(show(await renderContent())).not.toContain("To leave");
    mocks.listTripMembers.mockResolvedValue([person("u1")]);
    expect(show(await renderContent())).not.toContain("To leave");
  });
});

describe("EditTripPage of a trip that is over", () => {
  const trip = (ownerId: string) => ({
    id: "trip-1",
    name: "Hội An long weekend",
    startDate: "2027-03-12",
    endDate: "2027-03-15",
    timeZone: "Asia/Ho_Chi_Minh",
    currency: "VND",
    destination: null,
    ownerId,
    ownerName: "Ana Reyes",
    ownerImage: null,
  });
  // The names of the boxes a person can fill in.
  const boxes = (html: string) =>
    (html.match(/<(input|select|textarea)[^>]*>/g) ?? [])
      .filter((tag) => !tag.includes('type="hidden"'))
      .map((tag) => /name="([^"]*)"/.exec(tag)?.[1]);

  beforeEach(() => {
    // Midnight in Ho Chi Minh City after the last day; still March 15 in UTC.
    vi.setSystemTime(new Date("2027-03-15T17:00:00Z"));
  });

  it("gives the owner the last day to change and nothing else", async () => {
    mocks.getTripForMember.mockResolvedValue(trip("u1"));
    const html = renderToStaticMarkup(await renderContent());
    expect(html).toContain(">Trip settings</h1>");
    expect(html).toContain("You can still move its last day.");
    expect(html).toContain("Save last day");
    expect(boxes(html)).toEqual(["endDate"]);
    expect(html).not.toContain("data-form");
  });

  it("gives another member no form, and says who can move the last day", async () => {
    mocks.getTripForMember.mockResolvedValue(trip("someone-else"));
    const html = renderToStaticMarkup(await renderContent());
    expect(html).toContain(">Trip settings</h1>");
    expect(html).toContain("Only Ana, who owns it, can move its last day.");
    expect(html).not.toContain("Save last day");
    expect(boxes(html)).toEqual([]);
    expect(html).not.toContain("data-form");
  });
});
