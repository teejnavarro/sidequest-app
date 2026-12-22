import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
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

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getCurrentUserForPage.mockResolvedValue({ id: "u1", name: "Maya", image: null });
  mocks.getTripForMember.mockResolvedValue({ id: "trip-1", ownerId: "owner", currency: "PHP" });
  mocks.listBookingsForMember.mockResolvedValue([]);
  mocks.listScheduleForMember.mockResolvedValue([]);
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
