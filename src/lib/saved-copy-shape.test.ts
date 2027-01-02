import { describe, expect, it } from "vitest";
import { faceColorIndex } from "@/components/face-color";
import type { FlightView, StayView } from "@/lib/booking-view";

// The saved copy goes onto friends' phones, so it may hold only the fields the owner approved.
// The rows below carry everything the live pages know. Both results are compared whole: a field
// that is added, renamed or passed along by spreading a row turns these tests red.

async function loadShape() {
  try {
    return await import("./saved-copy-shape");
  } catch (error) {
    return expect.fail(`src/lib/saved-copy-shape.ts can't be loaded: ${error}`);
  }
}

const trip = {
  id: "trip-1",
  name: "Saigon barkada",
  destination: "Ho Chi Minh City",
  startDate: "2027-05-08",
  endDate: "2027-05-11",
  timeZone: "Asia/Ho_Chi_Minh",
  currency: "PHP",
  ownerId: "u1",
  ownerName: "Maya Cruz",
  ownerImage: "https://photos.example.test/maya",
  inviteCode: "made-up-code",
};

const schedule = [
  {
    id: "item-1",
    name: "Night market",
    ideaType: "food",
    ideaId: "idea-1",
    fromIdea: true,
    costPerPerson: 500,
    costCurrency: "PHP",
    notes: "Bring cash",
    day: "2027-05-08",
    slot: "time",
    time: "19:30",
    createdAt: new Date("2027-01-01T00:00:00Z"),
    updatedBy: { id: "u2", firstName: "Ben" },
  },
];

const shared = {
  pricePerPerson: 4800,
  priceCurrency: "PHP",
  updatedBy: "Ben",
  createdAt: new Date("2027-01-01T00:00:00Z"),
  logged: { costId: "cost-1", amount: 960000, currency: "PHP", paidBy: { firstName: "Migs", isYou: false } },
};
const leave = { code: "MNL", label: "MNL", place: "Manila", zone: "Asia/Manila", day: "2027-05-08", time: "08:15" };
const land = { code: null, label: "Long Thanh", place: "Ho Chi Minh City", zone: "Asia/Ho_Chi_Minh", day: "2027-05-08", time: "09:55" };
const flight: FlightView = {
  ...shared,
  id: "booking-1",
  kind: "flight",
  airline: "Cebu Pacific",
  flightNumber: "5J 5741",
  from: leave,
  to: land,
  durationMinutes: 160,
  reference: "QX7RTA",
  notes: "Two bags",
};
const stay: StayView = {
  ...shared,
  id: "booking-2",
  kind: "stay",
  name: "Lagoon View",
  link: "https://maps.app.goo.gl/abc",
  address: "12 Lagoon Road",
  checkIn: { day: "2027-05-08", time: "14:00" },
  checkOut: { day: "2027-05-11", time: null },
  nights: 3,
  reference: null,
  notes: null,
};

const friends = [
  {
    userId: "u2",
    name: "Ana Reyes",
    email: "ana@example.test",
    image: "https://photos.example.test/ana",
    accounts: [
      { id: "acc-1", kind: "gcash" as const, bankName: null, accountName: "Ana Reyes", number: "09171234567", hasQr: true },
      { id: "acc-2", kind: "bank" as const, bankName: "BDO", accountName: "Ana M Reyes", number: "001234567890", hasQr: false },
      { id: "acc-3", kind: "maya" as const, unreadable: true as const },
    ],
  },
];

const QR_PATH = "/profile/payment-details/acc-1/qr";

const savedWith = (qr: unknown) => ({
  id: "trip-1",
  name: "Saigon barkada",
  destination: "Ho Chi Minh City",
  startDate: "2027-05-08",
  endDate: "2027-05-11",
  timeZone: "Asia/Ho_Chi_Minh",
  schedule: [
    {
      id: "item-1",
      name: "Night market",
      ideaType: "food",
      fromIdea: true,
      notes: "Bring cash",
      day: "2027-05-08",
      slot: "time",
      time: "19:30",
      lastChangedBy: "Ben",
    },
  ],
  bookings: [
    {
      id: "booking-1",
      kind: "flight",
      airline: "Cebu Pacific",
      flightNumber: "5J 5741",
      from: leave,
      to: land,
      durationMinutes: 160,
      reference: "QX7RTA",
      notes: "Two bags",
    },
    {
      id: "booking-2",
      kind: "stay",
      name: "Lagoon View",
      checkIn: { day: "2027-05-08", time: "14:00" },
      checkOut: { day: "2027-05-11", time: null },
      nights: 3,
      address: "12 Lagoon Road",
      link: "https://maps.app.goo.gl/abc",
      reference: null,
      notes: null,
    },
  ],
  friends: [
    {
      firstName: "Ana",
      color: faceColorIndex("u2"),
      accounts: [
        { kind: "gcash", bankName: null, accountName: "Ana Reyes", number: "09171234567", qr },
        { kind: "bank", bankName: "BDO", accountName: "Ana M Reyes", number: "001234567890", qr: null },
        { kind: "maya", bankName: null, accountName: null, number: null, qr: null },
      ],
    },
  ],
});

describe("the saved copy of a trip", () => {
  it("holds exactly the approved fields, whatever else the rows hold", async () => {
    const { buildSavedTrip } = await loadShape();
    expect(buildSavedTrip({ trip, schedule, bookings: [flight, stay], friends })).toStrictEqual(savedWith(QR_PATH));
  });

  it("is stored on the phone with the picture's bytes in place of its address, and nothing more", async () => {
    const { buildSavedTrip, toStoredTrip } = await loadShape();
    const picture = Uint8Array.from([0xff, 0xd8, 0xff, 7]);
    const stored = toStoredTrip(
      buildSavedTrip({ trip, schedule, bookings: [flight, stay], friends }),
      new Map([[QR_PATH, picture.buffer]]),
    );
    const qr = stored.friends[0].accounts[0].qr;
    expect(qr).toBeInstanceOf(ArrayBuffer);
    expect([...new Uint8Array(qr as ArrayBuffer)]).toEqual([0xff, 0xd8, 0xff, 7]);
    expect(stored).toStrictEqual(savedWith(qr));
  });
});
