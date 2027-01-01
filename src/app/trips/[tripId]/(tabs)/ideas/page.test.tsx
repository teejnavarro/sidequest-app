import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import IdeasPage from "./page";

const mocks = vi.hoisted(() => ({
  getCurrentUserForPage: vi.fn(),
  getTripForMember: vi.fn(),
  listIdeasForMember: vi.fn(),
  hasScheduledIdeas: vi.fn(),
  notFound: vi.fn(() => {
    throw new Error("not-found");
  }),
}));

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({ notFound: mocks.notFound }));
vi.mock("@/lib/current-user", () => ({ getCurrentUserForPage: mocks.getCurrentUserForPage }));
vi.mock("@/lib/trips", () => ({ getTripForMember: mocks.getTripForMember }));
vi.mock("@/lib/ideas", () => ({
  listIdeasForMember: mocks.listIdeasForMember,
  hasScheduledIdeas: mocks.hasScheduledIdeas,
}));
vi.mock("@/app/trips/[tripId]/ideas/actions", () => ({
  voteAction: async () => ({ error: "unused" }),
  approveAction: async () => {},
  moveBackAction: async () => {},
}));

type ContentProps = {
  params: Promise<{ tripId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

// The page keeps its work in a component inside Suspense, so run that component directly.
async function render(search: Record<string, string | string[] | undefined> = {}) {
  const page = IdeasPage({
    params: Promise.resolve({ tripId: "trip-1" }),
    searchParams: Promise.resolve(search),
  } as Parameters<typeof IdeasPage>[0]) as ReactElement<{ children: ReactElement<ContentProps> }>;
  const content = page.props.children;
  const run = content.type as (props: ContentProps) => Promise<ReactElement>;
  return renderToStaticMarkup(await run(content.props));
}

const trip = {
  id: "trip-1",
  ownerId: "owner",
  startDate: "2027-05-08",
  endDate: "2027-05-11",
  timeZone: "Asia/Ho_Chi_Minh",
};
const person = (id: string, name: string) => ({ id, name, image: null });

const idea = (id: string, name: string, type: string, addedBy = person("u1", "Maya Cruz"), extra = {}) => ({
  id,
  name,
  type,
  duration: "short",
  link: null,
  area: null,
  costPerPerson: null,
  costCurrency: null,
  notes: null,
  createdAt: new Date("2027-01-01T00:00:00Z"),
  addedBy,
  up: 0,
  down: 0,
  myVote: null,
  approvedAt: null,
  approvedBy: null,
  ...extra,
});

beforeEach(() => {
  vi.clearAllMocks();
  // Before the trip ends, so it is running unless a test says so.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2027-01-01T12:00:00Z"));
  mocks.getCurrentUserForPage.mockResolvedValue({ id: "u1", name: "Maya Cruz", image: null });
  mocks.getTripForMember.mockResolvedValue(trip);
  mocks.listIdeasForMember.mockResolvedValue([]);
  mocks.hasScheduledIdeas.mockResolvedValue(false);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("the Ideas tab", () => {
  it("shows not found to someone who is not in the trip, and reads no ideas", async () => {
    mocks.getTripForMember.mockResolvedValue(null);
    await expect(render()).rejects.toThrow("not-found");
    expect(mocks.getTripForMember).toHaveBeenCalledWith("trip-1", "u1");
    expect(mocks.listIdeasForMember).not.toHaveBeenCalled();
  });

  it("sends a signed-out visitor away before looking anything up", async () => {
    mocks.getCurrentUserForPage.mockRejectedValue(new Error("redirect:/"));
    await expect(render()).rejects.toThrow("redirect:/");
    expect(mocks.getTripForMember).not.toHaveBeenCalled();
  });

  it("shows the empty state with one Add an idea button", async () => {
    const html = await render();
    expect(html).toContain("No ideas yet");
    expect(html).toContain("we should totally go here");
    expect(html).toContain("Start with one place you&#x27;d love to go.");
    expect(html.match(/Add an idea/g)).toHaveLength(1);
    expect(html).toContain('href="/trips/trip-1/ideas/new"');
    expect(html).not.toContain("Filter by type");
    expect(html).not.toContain("Every idea is on the schedule.");
  });

  it("says every idea is on the schedule when the trip has ideas but all are scheduled", async () => {
    mocks.hasScheduledIdeas.mockResolvedValue(true);
    const html = await render();
    expect(mocks.hasScheduledIdeas).toHaveBeenCalledWith("trip-1", "u1");
    expect(html).toContain("Every idea is on the schedule.");
    expect(html).not.toContain("No ideas yet");
    expect(html.match(/Add an idea/g)).toHaveLength(1);
    expect(html).toContain('href="/trips/trip-1/ideas/new"');
  });

  it("lists ideas in the order the privacy layer gives them (newest first)", async () => {
    mocks.listIdeasForMember.mockResolvedValue([
      idea("3", "Newest idea", "food"),
      idea("2", "Middle idea", "food"),
      idea("1", "Oldest idea", "food"),
    ]);
    const html = await render();
    expect(html.indexOf("Newest idea")).toBeLessThan(html.indexOf("Middle idea"));
    expect(html.indexOf("Middle idea")).toBeLessThan(html.indexOf("Oldest idea"));
    expect(html.match(/Add an idea/g)).toHaveLength(1);
  });

  describe("approved and not approved lists", () => {
    const ok = { approvedAt: new Date("2027-01-02T00:00:00Z"), approvedBy: { id: "u2", name: "Ben Reyes" } };
    const mixed = [
      idea("1", "Approved food", "food", person("u1", "Maya Cruz"), ok),
      idea("2", "Open food", "food"),
      idea("3", "Open nightlife", "nightlife"),
      idea("4", "Approved nightlife", "nightlife", person("u1", "Maya Cruz"), ok),
    ];
    const sectionOf = (html: string, title: string) =>
      html.match(new RegExp(`<section aria-label="${title}"[^>]*>[^]*?</section>`))?.[0] ?? "";

    it("shows the approved list first, then Ideas with 'most liked first', each with its count", async () => {
      mocks.listIdeasForMember.mockResolvedValue(mixed);
      const html = await render();
      expect(html.indexOf("Approved, not yet scheduled")).toBeGreaterThan(-1);
      expect(html.indexOf("Approved, not yet scheduled")).toBeLessThan(html.indexOf(">Ideas<"));
      const approvedSection = sectionOf(html, "Approved, not yet scheduled");
      const ideasSection = sectionOf(html, "Ideas");
      expect(approvedSection).toMatch(/<span class="tabular-nums">2<\/span>/);
      expect(approvedSection).toContain("Approved food");
      expect(approvedSection).toContain("Approved nightlife");
      expect(approvedSection).not.toContain("Open food");
      expect(approvedSection).toContain("Approved by Ben");
      expect(ideasSection).toMatch(/<span class="tabular-nums">2<\/span>/);
      expect(ideasSection).toContain("most liked first");
      expect(ideasSection).toContain("Open food");
      expect(ideasSection).toContain("Open nightlife");
      expect(ideasSection).not.toContain("Approved food");
    });

    it("leaves the approved section out when nothing is approved", async () => {
      mocks.listIdeasForMember.mockResolvedValue([idea("2", "Open food", "food")]);
      const html = await render();
      expect(html).not.toContain("Approved, not yet scheduled");
      expect(html).toContain("most liked first");
    });

    it("leaves the Ideas section out when everything is approved", async () => {
      mocks.listIdeasForMember.mockResolvedValue([mixed[0]]);
      const html = await render();
      expect(html).toContain("Approved, not yet scheduled");
      expect(html).not.toContain("most liked first");
      expect(html).not.toContain('aria-label="Ideas"');
    });

    it("applies the type filter to both lists while the chips count every idea", async () => {
      mocks.listIdeasForMember.mockResolvedValue(mixed);
      const html = await render({ type: "food" });
      expect(html).toContain("Approved food");
      expect(html).toContain("Open food");
      expect(html).not.toContain("Approved nightlife");
      expect(html).not.toContain("Open nightlife");
      const nav = html.match(/<nav[^>]*>[^]*?<\/nav>/)?.[0] ?? "";
      expect(nav).toMatch(/All\s*<span[^>]*>4<\/span>/);
      expect(nav).toMatch(/Nightlife\s*<span[^>]*>2<\/span>/);
    });

    it("leaves a list out when the filter empties it", async () => {
      mocks.listIdeasForMember.mockResolvedValue([mixed[0], mixed[2]]);
      const html = await render({ type: "nightlife" });
      expect(html).not.toContain("Approved, not yet scheduled");
      expect(html).toContain("Open nightlife");
    });

    it("keeps the order the privacy layer gives (most liked first) inside each list", async () => {
      mocks.listIdeasForMember.mockResolvedValue([
        idea("a", "Top liked", "food", person("u1", "Maya"), { up: 5 }),
        idea("b", "Less liked", "food", person("u1", "Maya"), { up: 1 }),
      ]);
      const html = await render();
      expect(html.indexOf("Top liked")).toBeLessThan(html.indexOf("Less liked"));
    });
  });

  it("shows names with accents exactly", async () => {
    mocks.listIdeasForMember.mockResolvedValue([idea("1", "Chợ Bến Thành", "sightseeing")]);
    expect(await render()).toContain("Chợ Bến Thành");
  });

  describe("filter chips", () => {
    const some = [
      idea("1", "A", "food"),
      idea("2", "B", "food"),
      idea("3", "C", "nightlife"),
    ];

    it("shows All with the total and only the types in use, with counts", async () => {
      mocks.listIdeasForMember.mockResolvedValue(some);
      const nav = (await render()).match(/<nav[^>]*>[^]*?<\/nav>/)?.[0] ?? "";
      expect(nav).toMatch(/All\s*<span[^>]*>3<\/span>/);
      expect(nav).toMatch(/Food\s*<span[^>]*>2<\/span>/);
      expect(nav).toMatch(/Nightlife\s*<span[^>]*>1<\/span>/);
      expect(nav).not.toContain("Sightseeing");
      expect(nav).not.toContain("Adventure");
      expect(nav).toContain('href="/trips/trip-1/ideas?type=food"');
      expect(nav).toContain('href="/trips/trip-1/ideas"');
    });

    it("filters by the type in the address and marks that chip", async () => {
      mocks.listIdeasForMember.mockResolvedValue(some);
      const html = await render({ type: "nightlife" });
      expect(html).toContain(">C<");
      expect(html).not.toContain(">A<");
      expect(html).not.toContain(">B<");
      const marked = html.match(/<a[^>]*aria-current="page"[^>]*>[^]*?<\/a>/g) ?? [];
      expect(marked).toHaveLength(1);
      expect(marked[0]).toContain("Nightlife");
    });

    it.each([
      ["an unknown type", "mystery"],
      ["a real type with no ideas", "adventure"],
      ["an empty type", ""],
      ["more than one type", ["food", "nightlife"]],
    ])("falls back to All for %s", async (_label, type) => {
      mocks.listIdeasForMember.mockResolvedValue(some);
      const html = await render({ type });
      for (const name of [">A<", ">B<", ">C<"]) expect(html).toContain(name);
      const marked = html.match(/<a[^>]*aria-current="page"[^>]*>[^]*?<\/a>/g) ?? [];
      expect(marked).toHaveLength(1);
      expect(marked[0]).toContain("All");
    });
  });

  describe("Edit idea", () => {
    const mine = idea("1", "Mine", "food", person("u1", "Maya Cruz"));
    const theirs = idea("2", "Theirs", "food", person("u2", "Ben Reyes"));

    it("is shown for the person's own ideas only", async () => {
      mocks.listIdeasForMember.mockResolvedValue([mine, theirs]);
      const html = await render();
      expect(html).toContain('href="/trips/trip-1/ideas/1/edit"');
      expect(html).not.toContain('href="/trips/trip-1/ideas/2/edit"');
    });

    it("is shown for every idea to the trip owner", async () => {
      mocks.getCurrentUserForPage.mockResolvedValue({ id: "owner", name: "Owner", image: null });
      mocks.listIdeasForMember.mockResolvedValue([mine, theirs]);
      const html = await render();
      expect(html).toContain('href="/trips/trip-1/ideas/1/edit"');
      expect(html).toContain('href="/trips/trip-1/ideas/2/edit"');
    });

    it("is not shown to another member who added neither", async () => {
      mocks.getCurrentUserForPage.mockResolvedValue({ id: "u3", name: "Third", image: null });
      mocks.listIdeasForMember.mockResolvedValue([mine, theirs]);
      expect(await render()).not.toContain("Edit idea");
    });
  });

  it("shows who added each idea", async () => {
    mocks.listIdeasForMember.mockResolvedValue([idea("2", "Theirs", "food", person("u2", "Ben Reyes"))]);
    expect(await render()).toContain("Added by Ben");
  });

  it("opens the link in a new tab safely, with the Google Maps label for a Maps link", async () => {
    mocks.listIdeasForMember.mockResolvedValue([
      idea("1", "Maps one", "food", person("u1", "Maya"), { link: "https://maps.app.goo.gl/abc" }),
      idea("2", "Plain one", "food", person("u1", "Maya"), { link: "https://example.com/place" }),
    ]);
    const html = await render();
    expect(html).toContain('href="https://maps.app.goo.gl/abc"');
    expect(html).toContain("Open in Google Maps");
    expect(html).toContain("Open link");
    expect(html.match(/target="_blank"/g)).toHaveLength(2);
    expect(html.match(/rel="noopener noreferrer"/g)).toHaveLength(2);
  });
});

describe("the Ideas tab of a trip that is over", () => {
  const LOCK_NOTE = "This trip is over, so the plan can&#x27;t be changed. You can still add and edit costs.";

  beforeEach(() => {
    // Midnight in Ho Chi Minh City after the last day; still May 11 in UTC.
    vi.setSystemTime(new Date("2027-05-11T17:00:00Z"));
    // The owner could change every idea while the trip was running.
    mocks.getCurrentUserForPage.mockResolvedValue({ id: "owner", name: "Owner", image: null });
  });

  it("shows the votes as plain counts and offers no change to any idea", async () => {
    mocks.listIdeasForMember.mockResolvedValue([
      idea("1", "Approved one", "food", undefined, {
        up: 3,
        approvedAt: new Date("2027-01-02T00:00:00Z"),
        approvedBy: { id: "u2", name: "Ben Reyes" },
      }),
      idea("2", "Open one", "food", undefined, { up: 2, down: 1, notes: "Go early." }),
    ]);
    const html = await render();
    expect(html).toContain(LOCK_NOTE);
    expect(html).toContain("3 thumbs up, 0 thumbs down");
    expect(html).toContain("2 thumbs up, 1 thumbs down");
    expect(html).toContain("Go early.");
    expect(html).not.toContain("aria-pressed"); // the thumbs to tap
    expect(html).not.toContain('name="ideaId"'); // Approve and Move back
    expect(html).not.toContain("/schedule/add"); // Schedule it
    expect(html).not.toContain('href="/trips/trip-1/ideas/'); // Add an idea, Edit idea
  });

  it.each([
    ["nobody added an idea", false, "Nobody added an idea to this trip."],
    ["every idea is on the schedule", true, "You&#x27;ll find them on the Schedule tab."],
  ])("says when %s, without offering to add one", async (_label, scheduled, words) => {
    mocks.hasScheduledIdeas.mockResolvedValue(scheduled);
    const html = await render();
    expect(html).toContain(LOCK_NOTE);
    expect(html).toContain(words);
    expect(html).not.toContain('href="/trips/trip-1/ideas/');
  });
});
