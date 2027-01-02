import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import TripsPage from "./page";

const mocks = vi.hoisted(() => ({
  getCurrentUserForPage: vi.fn(),
  listMyTrips: vi.fn(),
  cookies: new Map<string, string>(),
}));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (mocks.cookies.has(name) ? { name, value: mocks.cookies.get(name) } : undefined),
    has: (name: string) => mocks.cookies.has(name),
  }),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/app/actions", () => ({ signOut: vi.fn() }));
vi.mock("@/lib/current-user", () => ({ getCurrentUserForPage: mocks.getCurrentUserForPage }));
vi.mock("@/lib/trips", () => ({ listMyTrips: mocks.listMyTrips }));
// The real card draws nothing on the server: only the browser knows whether it can be installed.
vi.mock("@/components/install-card", () => ({ InstallCard: () => <p>The install card</p> }));

const trip = {
  id: "trip-1",
  name: "Hội An long weekend",
  startDate: "2027-03-12",
  endDate: "2027-03-15",
  timeZone: "Asia/Manila",
  currency: "PHP",
  destination: null,
  members: [],
  myBalance: null,
};

// The page keeps its data in a component inside Suspense, so run that component directly.
async function renderContent() {
  const content = (TripsPage() as ReactElement<{ children: ReactElement }>).props.children;
  return renderToStaticMarkup(await (content.type as () => Promise<ReactElement>)());
}

// The card, the trip and the empty page's title, in the order they stand on the page.
const parts = (html: string) => html.match(/The install card|Hội An long weekend|Start your first trip/g);

beforeEach(() => {
  vi.clearAllMocks();
  mocks.cookies.clear();
  mocks.getCurrentUserForPage.mockResolvedValue({ id: "u1", name: "Maya", image: null });
  mocks.listMyTrips.mockResolvedValue([trip]);
});

describe("TripsPage", () => {
  it("has the Get the app card above the trips, only for someone with a trip who hasn't closed it", async () => {
    const withTrip = parts(await renderContent());

    mocks.cookies.set("install-card", "closed");
    const afterClosing = parts(await renderContent());

    mocks.cookies.clear();
    mocks.listMyTrips.mockResolvedValue([]);
    const withoutTrips = parts(await renderContent());

    expect({ withTrip, afterClosing, withoutTrips }).toEqual({
      withTrip: ["The install card", "Hội An long weekend"],
      afterClosing: ["Hội An long weekend"],
      withoutTrips: ["Start your first trip"],
    });
  });
});
