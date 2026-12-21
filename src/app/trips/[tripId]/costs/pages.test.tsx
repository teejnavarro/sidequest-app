import { isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import LogCostPage from "./new/page";
import EditCostPage from "./[costId]/edit/page";
import { CostForm } from "@/components/cost-form";

const mocks = vi.hoisted(() => ({
  getCurrentUserForPage: vi.fn(),
  getTripForMember: vi.fn(),
  listCostPeople: vi.fn(),
  getCostForMember: vi.fn(),
  getNewCostDefaults: vi.fn(),
  getBookingForMember: vi.fn(),
  notFound: vi.fn(() => {
    throw new Error("not-found");
  }),
}));

vi.mock("next/navigation", () => ({ notFound: mocks.notFound }));
vi.mock("@/lib/current-user", () => ({ getCurrentUserForPage: mocks.getCurrentUserForPage }));
vi.mock("@/lib/trips", () => ({
  getTripForMember: mocks.getTripForMember,
  listCostPeople: mocks.listCostPeople,
}));
vi.mock("@/lib/bookings", () => ({ getBookingForMember: mocks.getBookingForMember }));
vi.mock("@/lib/costs", () => ({
  getCostForMember: mocks.getCostForMember,
  getNewCostDefaults: mocks.getNewCostDefaults,
}));
// Show the forms' props as text, so the pages' choices can be read.
vi.mock("@/components/cost-form", () => ({
  CostForm: (props: Record<string, unknown>) => <pre data-form>{JSON.stringify(props)}</pre>,
}));

type Props = {
  params: Promise<{ tripId: string; costId?: string }>;
  searchParams: Promise<Record<string, string | string[]>>;
};

// Each page keeps its work in a component inside Suspense, so run that component directly.
async function load(page: (props: never) => unknown, costId?: string, search: Record<string, string> = {}) {
  const element = (page as (props: Props) => ReactElement<{ children: ReactElement<Props> }>)({
    params: Promise.resolve({ tripId: "trip-1", costId }),
    searchParams: Promise.resolve(search),
  });
  const content = element.props.children;
  const render = content.type as (props: Props) => Promise<ReactElement>;
  return render(content.props);
}

async function run(...args: Parameters<typeof load>) {
  return renderToStaticMarkup(await load(...args));
}

// The form's element as the page returns it. Its key never reaches the markup, and React starts a fresh form
// when the key changes.
function findForm(node: ReactNode): ReactElement<{ costId: string }> | null {
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = findForm(child);
      if (found) return found;
    }
    return null;
  }
  if (!isValidElement<{ children?: ReactNode }>(node)) return null;
  return node.type === CostForm ? (node as ReactElement<{ costId: string }>) : findForm(node.props.children);
}

// The mocked form prints its props as JSON, which the markup escapes; read it back plainly.
const formProps = (html: string) =>
  JSON.parse(
    html
      .match(/<pre data-form[^>]*>(.*?)<\/pre>/)![1]
      .replaceAll("&quot;", '"')
      .replaceAll("&lt;", "<")
      .replaceAll("&gt;", ">")
      .replaceAll("&amp;", "&"),
  );

const trip = {
  id: "trip-1",
  name: "Saigon barkada",
  startDate: "2027-05-08",
  endDate: "2027-05-11",
  timeZone: "Asia/Manila",
  currency: "PHP",
};

const members = [
  { id: "u1", spotId: "a", name: "Maya Cruz", image: null, isGuest: false, hasLeft: false },
  { id: "u2", spotId: "b", name: "Ben Lim", image: null, isGuest: false, hasLeft: false },
  { id: "g", spotId: "g", name: "Dana Reyes", image: null, isGuest: true, hasLeft: false },
];

const cost = {
  id: "cost-1",
  description: "Dinner <b>",
  amount: 125050,
  currency: "PHP",
  category: "food",
  spentOn: "2027-05-09",
  paidBy: "b",
  original: null,
  shares: [
    { spotId: "a", amount: 62525, originalAmount: null },
    { spotId: "b", amount: 62525, originalAmount: null },
  ],
  updatedAt: new Date("2027-05-09T10:00:00.123Z"),
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2027-05-09T20:00:00Z")); // already May 10 in Manila
  mocks.getCurrentUserForPage.mockResolvedValue({ id: "u1", name: "Maya Cruz", image: null });
  mocks.getTripForMember.mockResolvedValue(trip);
  mocks.listCostPeople.mockResolvedValue(members);
  mocks.getCostForMember.mockResolvedValue(cost);
  mocks.getNewCostDefaults.mockResolvedValue({ currency: "PHP", rate: "" });
  mocks.getBookingForMember.mockResolvedValue(null);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("Log a cost page", () => {
  it("checks membership itself and shows not found to a stranger", async () => {
    mocks.getTripForMember.mockResolvedValue(null);
    await expect(run(LogCostPage)).rejects.toThrow("not-found");
    expect(mocks.getTripForMember).toHaveBeenCalledWith("trip-1", "u1");
    expect(mocks.listCostPeople).not.toHaveBeenCalled();
  });

  it("sends a signed-out visitor away before looking anything up", async () => {
    mocks.getCurrentUserForPage.mockRejectedValue(new Error("redirect:/"));
    await expect(run(LogCostPage)).rejects.toThrow("redirect:/");
    expect(mocks.getTripForMember).not.toHaveBeenCalled();
  });

  it("starts paid by you, split between everyone, dated today in the trip's own zone", async () => {
    const html = await run(LogCostPage);
    expect(html).toContain("Log a cost");
    const props = formProps(html);
    expect(props).toMatchObject({
      mode: "new",
      tripId: "trip-1",
      currency: "PHP",
      updatedAt: "",
      values: { paidBy: "a", sharedBy: ["a", "b", "g"], spentOn: "2027-05-10", description: "", amount: "", category: "" },
    });
    expect(props.costId).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("uses the trip's first day while the trip has not started", async () => {
    vi.setSystemTime(new Date("2027-01-01T12:00:00Z"));
    expect(formProps(await run(LogCostPage)).values.spentOn).toBe("2027-05-08");
  });

  it("offers guests next to members, with first names and the Guest flag", async () => {
    const people = formProps(await run(LogCostPage)).people;
    expect(people.map((p: { name: string; isGuest: boolean; isYou: boolean }) => [p.name, p.isGuest, p.isYou])).toEqual([
      ["Maya", false, true],
      ["Ben", false, false],
      ["Dana", true, false],
    ]);
  });

  it("asks for the people without a cost id, so nobody who left is offered", async () => {
    await run(LogCostPage);
    expect(mocks.listCostPeople).toHaveBeenCalledWith("trip-1", "u1", null);
  });

  it("makes a new id each time the page is opened", async () => {
    const one = formProps(await run(LogCostPage)).costId;
    const two = formProps(await run(LogCostPage)).costId;
    expect(one).not.toBe(two);
  });

  it("opens filled in from the booking it was opened from, with a way back to Bookings", async () => {
    mocks.getBookingForMember.mockResolvedValue({
      id: "booking-1",
      kind: "stay",
      name: "Lagoon View Cottages",
      pricePerPerson: 1300,
      priceCurrency: "PHP",
    });
    const html = await run(LogCostPage, undefined, { booking: "booking-1" });
    expect(mocks.getBookingForMember).toHaveBeenCalledWith("trip-1", "booking-1", "u1");
    expect(formProps(html)).toMatchObject({
      booking: { id: "booking-1", kind: "stay", title: "Lagoon View Cottages" },
      amountHelp: "₱1,300 each × 3 people, from the booking. Change it to what was really paid.",
      values: {
        description: "Lagoon View Cottages",
        amount: "3900.00",
        category: "lodging",
        paidBy: "a",
        sharedBy: ["a", "b", "g"],
        spentOn: "2027-05-10",
      },
    });
    expect(html).toContain('href="/trips/trip-1/bookings"');
  });

  it("opens a booking's price in the trip's currency with no rate, even after a cost in another currency", async () => {
    mocks.getNewCostDefaults.mockResolvedValue({ currency: "USD", rate: "0.017" });
    mocks.getBookingForMember.mockResolvedValue({
      id: "booking-1",
      kind: "stay",
      name: "Lagoon View Cottages",
      pricePerPerson: 1300,
      priceCurrency: "PHP",
    });
    const html = await run(LogCostPage, undefined, { booking: "booking-1" });
    expect(formProps(html).values).toMatchObject({ amount: "3900.00", currency: "PHP", rate: "" });
  });

  it("starts a fresh form for another booking, no booking or changed values, and keeps it for the same booking", async () => {
    const stay = { id: "booking-1", kind: "stay", name: "Lagoon View Cottages", pricePerPerson: 1300, priceCurrency: "PHP" };
    const open = async (booking: typeof stay | null) => {
      mocks.getBookingForMember.mockResolvedValue(booking);
      const form = findForm(await load(LogCostPage, undefined, booking ? { booking: booking.id } : {}));
      return { key: form!.key, costId: form!.props.costId };
    };

    const first = await open(stay);
    const again = await open(stay);
    expect(again.costId).not.toBe(first.costId);
    expect(again.key).toBe(first.key);

    // The other booking has the same name and price, so only its id tells them apart.
    expect((await open({ ...stay, id: "booking-2" })).key).not.toBe(first.key);
    expect((await open(null)).key).not.toBe(first.key);
    expect((await open({ ...stay, pricePerPerson: 1400 })).key).not.toBe(first.key);
    expect((await open({ ...stay, name: "Lagoon View Villas" })).key).not.toBe(first.key);
  });

  it("opens the usual empty form when the booking is not one this person can see", async () => {
    const html = await run(LogCostPage, undefined, { booking: "someone-elses" });
    expect(formProps(html)).toMatchObject({
      booking: null,
      amountHelp: null,
      values: { description: "", amount: "", category: "" },
    });
    expect(html).toContain('href="/trips/trip-1/costs"');
  });
});

describe("Edit cost page, people who left", () => {
  it("asks for the people with the cost id and passes on who left", async () => {
    mocks.listCostPeople.mockResolvedValue([
      ...members,
      { id: "u3", spotId: "l", name: "Lou Tan", image: null, isGuest: false, hasLeft: true },
    ]);
    const people = formProps(await run(EditCostPage, "cost-1")).people;
    expect(mocks.listCostPeople).toHaveBeenCalledWith("trip-1", "u1", "cost-1");
    expect(people.map((p: { name: string; hasLeft: boolean }) => [p.name, p.hasLeft])).toEqual([
      ["Maya", false],
      ["Ben", false],
      ["Dana", false],
      ["Lou", true],
    ]);
  });
});

describe("Edit cost page", () => {
  it("checks membership itself, and a missing cost looks the same as a stranger", async () => {
    mocks.getTripForMember.mockResolvedValue(null);
    await expect(run(EditCostPage, "cost-1")).rejects.toThrow("not-found");
    mocks.getTripForMember.mockResolvedValue(trip);
    mocks.getCostForMember.mockResolvedValue(null);
    await expect(run(EditCostPage, "cost-1")).rejects.toThrow("not-found");
    expect(mocks.getCostForMember).toHaveBeenCalledWith("trip-1", "cost-1", "u1");
  });

  it("fills the form from the saved cost, with the time it was last saved, and offers Delete cost", async () => {
    const html = await run(EditCostPage, "cost-1");
    expect(html).toContain("Edit cost");
    expect(formProps(html)).toMatchObject({
      mode: "edit",
      costId: "cost-1",
      currency: "PHP",
      updatedAt: "2027-05-09T10:00:00.123Z",
      values: {
        description: "Dinner <b>",
        amount: "1250.50",
        paidBy: "b",
        sharedBy: ["a", "b"],
        spentOn: "2027-05-09",
        category: "food",
      },
    });
    expect(html).toContain('href="/trips/trip-1/costs/cost-1/delete"');
    expect(html).toContain("Delete cost");
    expect(html).toContain('href="/trips/trip-1/costs/cost-1"'); // the back link returns to the cost's page
    expect(html).toContain(">Cost</span>");
  });

  it("gives the form the photo route only when the cost has a photo, never a storage path", async () => {
    expect(formProps(await run(EditCostPage, "cost-1")).photoSrc).toBeNull();
    mocks.getCostForMember.mockResolvedValue({ ...cost, hasPhoto: true });
    const html = await run(EditCostPage, "cost-1");
    expect(formProps(html).photoSrc).toBe("/trips/trip-1/costs/cost-1/photo");
    expect(html).not.toContain("cost-photos/");
  });

  it("lists guests in both pickers and shows a zero-decimal cost without decimals", async () => {
    mocks.getCostForMember.mockResolvedValue({ ...cost, currency: "VND", amount: 250000 });
    const props = formProps(await run(EditCostPage, "cost-1"));
    expect(props.people.some((p: { isGuest: boolean }) => p.isGuest)).toBe(true);
    expect(props.values.amount).toBe("250000");
  });
});
