import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { BookingCard } from "./booking-card";
import type { FlightView, StayView } from "@/lib/booking-view";

vi.mock("server-only", () => ({}));

const manilaToSaigon: FlightView = {
  id: "booking-1",
  kind: "flight",
  airline: "Cebu Pacific",
  flightNumber: "5J 5741",
  from: { code: "MNL", label: "MNL", place: "Manila", zone: "Asia/Manila", day: "2027-05-08", time: "08:15" },
  to: { code: "SGN", label: "SGN", place: "Ho Chi Minh City", zone: "Asia/Ho_Chi_Minh", day: "2027-05-08", time: "09:55" },
  durationMinutes: 160,
  reference: null,
  notes: null,
  pricePerPerson: null,
  priceCurrency: null,
  updatedBy: "Maya",
  createdAt: new Date("2027-01-01T00:00:00Z"),
  logged: null,
};

describe("BookingCard (P6)", () => {
  it("shows a Manila to Ho Chi Minh City flight in each airport's own time", () => {
    const html = renderToStaticMarkup(<BookingCard view={manilaToSaigon} tripId="trip-1" />);
    const order = ["08:15", "Manila time", "09:55", "Ho Chi Minh City time"].map((text) => html.indexOf(text));
    expect(order.every((index) => index >= 0)).toBe(true);
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });
});

describe("BookingCard, logging it as a paid cost", () => {
  const text = (html: string) => html.replace(/<[^>]+>/g, "").replace(/\s+/g, " ");

  it("offers Log this as a paid cost, opening the cost form for this booking, until it is logged", () => {
    const html = renderToStaticMarkup(<BookingCard view={manilaToSaigon} tripId="trip-1" />);
    expect(html).toMatch(/<a [^>]*href="\/trips\/trip-1\/costs\/new\?booking=booking-1"[^>]*>(?:(?!<\/a>).)*Log this as a paid cost<\/a>/);
    expect(html).not.toContain("Logged in Costs");
  });

  it("shows the amount, who paid and a link to the cost once logged, and no longer offers to log it", () => {
    const logged = { costId: "cost-9", amount: 520000, currency: "PHP", paidBy: { firstName: "Migs", isYou: false } };
    const html = renderToStaticMarkup(<BookingCard view={{ ...manilaToSaigon, logged }} tripId="trip-1" />);
    expect(text(html)).toContain("Logged in Costs: ₱5,200.00, paid by Migs");
    expect(html).toMatch(/<a [^>]*href="\/trips\/trip-1\/costs\/cost-9"[^>]*>See cost/);
    expect(html).not.toContain("Log this as a paid cost");
    expect(html).not.toContain("costs/new");

    const mine = { ...logged, paidBy: { firstName: "Maya", isYou: true } };
    expect(text(renderToStaticMarkup(<BookingCard view={{ ...manilaToSaigon, logged: mine }} tripId="trip-1" />))).toContain(
      "paid by you",
    );
  });
});

describe("BookingCard, opening a stay in Google Maps", () => {
  const stay: StayView = {
    ...manilaToSaigon,
    kind: "stay",
    name: "Lagoon View Cottages",
    link: "https://maps.app.goo.gl/abc",
    address: null,
    checkIn: { day: "2027-05-08", time: null },
    checkOut: { day: "2027-05-09", time: null },
    nights: 1,
  };
  const html = (over: Partial<StayView> = {}) =>
    renderToStaticMarkup(<BookingCard view={{ ...stay, ...over }} tripId="trip-1" />);

  it("opens the saved link and never prints it, and has no map button without one", () => {
    expect(html()).toMatch(/<a href="https:\/\/maps\.app\.goo\.gl\/abc"[^>]*>(?:(?!<\/a>).)*Open in Google Maps<\/a>/);
    expect(html().replace(/<[^>]+>/g, "")).not.toContain("https://");
    expect(html({ link: "https://www.google.com/maps/place/Lagoon+View/" })).toMatch(
      /<\/a><iframe src="https:\/\/www\.google\.com\/maps\?q=Lagoon%20View[^>]*title="Map of Lagoon View Cottages"/,
    );
    expect(html({ link: "https://example.com" })).not.toContain("<iframe");
    expect(html({ link: null })).not.toContain("Google Maps");
  });
});
