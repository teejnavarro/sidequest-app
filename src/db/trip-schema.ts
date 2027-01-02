import {
  bigint,
  boolean,
  check,
  date,
  index,
  integer,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { user } from "./auth-schema";

export const trip = pgTable("trip", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  name: text("name").notNull(),
  // Calendar days with no time of day. String mode keeps "2027-03-12" exactly as typed.
  startDate: date("start_date", { mode: "string" }).notNull(),
  endDate: date("end_date", { mode: "string" }).notNull(),
  timeZone: text("time_zone").notNull(),
  currency: text("currency").notNull(),
  // Where the trip goes (optional), for example a city. Empty is stored as null.
  destination: text("destination"),
  // The secret in the invite link. The database fills it with 122 random bits, also
  // for trips that already exist. Never sent to anyone who is not a member.
  inviteCode: text("invite_code")
    .notNull()
    .unique()
    .default(sql`gen_random_uuid()::text`),
  // No cascade from user: the account deletion story decides what happens here.
  ownerId: text("owner_id")
    .notNull()
    .references(() => user.id),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at")
    .defaultNow()
    .$onUpdate(() => /* @__PURE__ */ new Date())
    .notNull(),
});

// A spot in the trip: either a signed-in person (userId) or a guest who has no account
// yet (guestName, addedBy). Claiming a guest fills in userId on the same row, so anything
// tied to the spot (costs later) keeps working.
export const tripMember = pgTable(
  "trip_member",
  {
    // The database fills it, also for rows that already exist.
    id: text("id")
      .primaryKey()
      .default(sql`gen_random_uuid()::text`),
    tripId: text("trip_id")
      .notNull()
      .references(() => trip.id, { onDelete: "cascade" }),
    // Null while the spot is a guest.
    userId: text("user_id").references(() => user.id),
    // Only while the spot is a guest.
    guestName: text("guest_name"),
    // Who added the guest. Null for people who joined. No cascade, like the other user links.
    addedBy: text("added_by").references(() => user.id),
    // When the spot was made; the order of the list.
    joinedAt: timestamp("joined_at").defaultNow().notNull(),
    // Set when the person leaves or is removed; cleared when they rejoin by the invite
    // link. The row stays so costs keep pointing at the spot. Guests never have it
    // (they are deleted instead).
    leftAt: timestamp("left_at"),
    // The person turned this trip's notifications off.
    muted: boolean("muted").notNull().default(false),
  },
  (table) => [
    index("trip_member_userId_idx").on(table.userId),
    // A person is in a trip once (nulls don't clash).
    uniqueIndex("trip_member_trip_user_unique").on(table.tripId, table.userId),
    // A guest name is used once per trip, ignoring capitals.
    uniqueIndex("trip_member_trip_guest_name_unique")
      .on(table.tripId, sql`lower(${table.guestName})`)
      .where(sql`${table.guestName} is not null`),
    check(
      "trip_member_kind_check",
      sql`(${table.userId} is null) <> (${table.guestName} is null)`,
    ),
    check(
      "trip_member_left_person_check",
      sql`${table.leftAt} is null or ${table.userId} is not null`,
    ),
  ],
);

// Something the group might do on the trip. Ideas go with their trip when it is deleted.
export const idea = pgTable(
  "idea",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    tripId: text("trip_id")
      .notNull()
      .references(() => trip.id, { onDelete: "cascade" }),
    // Saved exactly as typed, accents and all.
    name: text("name").notNull(),
    type: text("type").notNull(), // one of IDEA_TYPES
    duration: text("duration").notNull(), // "short" | "half" | "full"
    link: text("link"),
    area: text("area"),
    // Whole units of the trip's currency. Null when left blank.
    costPerPerson: integer("cost_per_person"),
    // The trip's currency at the time the cost was saved.
    costCurrency: text("cost_currency"),
    notes: text("notes"),
    // Null means not approved. Any member can approve and move it back.
    approvedAt: timestamp("approved_at"),
    // No cascade, like createdBy: the account deletion story decides.
    approvedBy: text("approved_by").references(() => user.id),
    // No cascade from user: the account deletion story decides what happens here.
    createdBy: text("created_by")
      .notNull()
      .references(() => user.id),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => /* @__PURE__ */ new Date())
      .notNull(),
  },
  (table) => [index("idea_tripId_idx").on(table.tripId)],
);

// One thumbs up or down per person per idea. Votes go with their idea.
export const ideaVote = pgTable(
  "idea_vote",
  {
    ideaId: text("idea_id")
      .notNull()
      .references(() => idea.id, { onDelete: "cascade" }),
    // No cascade from user: the account deletion story decides what happens here.
    userId: text("user_id")
      .notNull()
      .references(() => user.id),
    value: smallint("value").notNull(), // 1 (up) or -1 (down)
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => /* @__PURE__ */ new Date())
      .notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.ideaId, table.userId] }),
    index("idea_vote_userId_idx").on(table.userId),
    check("idea_vote_value_check", sql`${table.value} in (1, -1)`),
  ],
);

// One thing on the day-by-day schedule: either an approved idea (ideaId set, the name
// comes from the idea) or a new item with its own name. Items go with their trip or idea.
export const scheduleItem = pgTable(
  "schedule_item",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    tripId: text("trip_id")
      .notNull()
      .references(() => trip.id, { onDelete: "cascade" }),
    // Null for a new item. An idea is on the schedule at most once.
    ideaId: text("idea_id").references(() => idea.id, { onDelete: "cascade" }),
    // Only for new items; an idea item shows the idea's name.
    name: text("name"),
    notes: text("notes"),
    // A trip day, "YYYY-MM-DD".
    day: date("day", { mode: "string" }).notNull(),
    slot: text("slot").notNull(), // "full" | "morning" | "afternoon" | "evening" | "time"
    // Wall-clock "HH:MM" in the trip's own time zone, never converted. Only when slot is "time".
    time: text("time"),
    // No cascade from user: the account deletion story decides what happens here.
    updatedBy: text("updated_by")
      .notNull()
      .references(() => user.id),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => /* @__PURE__ */ new Date())
      .notNull(),
  },
  (table) => [
    index("schedule_item_tripId_idx").on(table.tripId),
    uniqueIndex("schedule_item_ideaId_unique").on(table.ideaId),
    check(
      "schedule_item_kind_check",
      sql`(${table.ideaId} is null) <> (${table.name} is null)`,
    ),
    check(
      "schedule_item_time_check",
      sql`(${table.slot} = 'time') = (${table.time} is not null)`,
    ),
  ],
);

// One shared cost. The amount is whole minor units of `currency` (centavos; whole dong).
// Costs go with their trip. The id is made by the form, so a double tap saves once.
export const cost = pgTable(
  "cost",
  {
    id: text("id").primaryKey(),
    tripId: text("trip_id")
      .notNull()
      .references(() => trip.id, { onDelete: "cascade" }),
    description: text("description").notNull(),
    amount: bigint("amount", { mode: "number" }).notNull(),
    // The trip's currency when the cost was saved.
    currency: text("currency").notNull(),
    // A spot (trip_member.id), not a user, so a claimed guest keeps its costs. No cascade.
    paidBy: text("paid_by")
      .notNull()
      .references(() => tripMember.id),
    // Null or one of COST_CATEGORIES.
    category: text("category"),
    // A calendar day, "YYYY-MM-DD".
    spentOn: date("spent_on", { mode: "string" }).notNull(),
    // No cascade from user: the account deletion story decides what happens here.
    createdBy: text("created_by")
      .notNull()
      .references(() => user.id),
    updatedBy: text("updated_by")
      .notNull()
      .references(() => user.id),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => /* @__PURE__ */ new Date())
      .notNull(),
    // Foreign-currency cost: the amount in `original_currency`, and the rate typed as
    // "1 <trip currency> = <rate> <original currency>" (null when the card amount was typed).
    originalAmount: bigint("original_amount", { mode: "number" }),
    originalCurrency: text("original_currency"),
    rate: text("rate"),
    // Trash: set by Delete, cleared by Restore. No cascade from user, like created_by.
    deletedAt: timestamp("deleted_at"),
    deletedBy: text("deleted_by").references(() => user.id),
    // One optional receipt photo: a private Blob path (never sent to the browser), who added it
    // and when. A photo change does not touch updated_at / updated_by. No cascade from user.
    photoPath: text("photo_path"),
    photoBy: text("photo_by").references(() => user.id),
    photoAt: timestamp("photo_at"),
    // The booking this cost was logged from (SQ-017), or null. Deleting the booking
    // clears this and moves the cost to the trash (deleteBooking).
    bookingId: text("booking_id").references(() => booking.id, { onDelete: "set null" }),
  },
  (table) => [
    index("cost_tripId_idx").on(table.tripId),
    index("cost_bookingId_idx").on(table.bookingId),
    check("cost_amount_positive", sql`${table.amount} > 0`),
    check(
      "cost_original_pair",
      sql`(${table.originalAmount} is null) = (${table.originalCurrency} is null)`,
    ),
    check(
      "cost_original_positive",
      sql`${table.originalAmount} is null or ${table.originalAmount} > 0`,
    ),
    check(
      "cost_original_differs",
      sql`${table.originalCurrency} is null or ${table.originalCurrency} <> ${table.currency}`,
    ),
    check(
      "cost_rate_needs_original",
      sql`${table.rate} is null or ${table.originalAmount} is not null`,
    ),
    check(
      "cost_rate_format",
      sql`${table.rate} is null or ${table.rate} ~ '^[0-9]{1,7}(\\.[0-9]{1,6})?$'`,
    ),
    check("cost_deleted_pair", sql`(${table.deletedAt} is null) = (${table.deletedBy} is null)`),
  ],
);

// One person's part of a cost. Shares of a cost add up to cost.amount (see splitEqually).
export const costShare = pgTable(
  "cost_share",
  {
    costId: text("cost_id")
      .notNull()
      .references(() => cost.id, { onDelete: "cascade" }),
    // A spot (trip_member.id). No cascade: a spot that is in a cost can't be deleted.
    spotId: text("spot_id")
      .notNull()
      .references(() => tripMember.id),
    amount: bigint("amount", { mode: "number" }).notNull(),
    // The share in the cost's original currency; set only when cost.original_amount is set.
    originalAmount: bigint("original_amount", { mode: "number" }),
  },
  (table) => [
    primaryKey({ columns: [table.costId, table.spotId] }),
    index("cost_share_spotId_idx").on(table.spotId),
    check("cost_share_amount_nonnegative", sql`${table.amount} >= 0`),
    check(
      "cost_share_original_nonnegative",
      sql`${table.originalAmount} is null or ${table.originalAmount} >= 0`,
    ),
  ],
);

// A person's own receiving details (GCash, Maya or a bank account), shown only to people who
// share a trip with them (see src/lib/payments.ts). Bank name, account name and number are
// stored locked (src/lib/payment-lock.ts).
// No cascade from user: the account deletion story deletes these rows and their QR files.
export const paymentAccount = pgTable(
  "payment_account",
  {
    id: text("id")
      .primaryKey()
      .default(sql`gen_random_uuid()::text`),
    userId: text("user_id")
      .notNull()
      .references(() => user.id),
    // One of gcash, maya, bank.
    kind: text("kind").notNull(),
    // Set only for a bank account.
    bankName: text("bank_name"),
    accountName: text("account_name").notNull(),
    accountNumber: text("account_number").notNull(),
    // The pathname of the QR image in the private Blob store, e.g. "qr/<uuid>.jpg".
    qrPath: text("qr_path"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => /* @__PURE__ */ new Date())
      .notNull(),
  },
  (table) => [
    index("payment_account_userId_idx").on(table.userId),
    check("payment_account_kind_check", sql`${table.kind} in ('gcash', 'maya', 'bank')`),
    check(
      "payment_account_bank_name_check",
      sql`(${table.kind} = 'bank') = (${table.bankName} is not null)`,
    ),
  ],
);

// One recorded payment between two spots of a trip. The amount is whole minor units of
// `currency` (the trip's currency when saved). The id is made by the form, so a double tap
// saves once. Payments go with their trip; spots are NO ACTION, so a spot in a payment can't
// be deleted.
export const payment = pgTable(
  "payment",
  {
    id: text("id").primaryKey(),
    tripId: text("trip_id")
      .notNull()
      .references(() => trip.id, { onDelete: "cascade" }),
    fromSpot: text("from_spot")
      .notNull()
      .references(() => tripMember.id),
    toSpot: text("to_spot")
      .notNull()
      .references(() => tripMember.id),
    amount: bigint("amount", { mode: "number" }).notNull(),
    currency: text("currency").notNull(),
    // One of gcash, maya, bank, cash.
    method: text("method").notNull(),
    // The pathname of the receipt image in the private Blob store.
    receiptPath: text("receipt_path"),
    // No cascade from user, like cost.created_by.
    createdBy: text("created_by")
      .notNull()
      .references(() => user.id),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    index("payment_tripId_idx").on(table.tripId),
    index("payment_fromSpot_idx").on(table.fromSpot),
    index("payment_toSpot_idx").on(table.toSpot),
    check("payment_spots_differ", sql`${table.fromSpot} <> ${table.toSpot}`),
    check("payment_amount_positive", sql`${table.amount} > 0`),
    check("payment_method_check", sql`${table.method} in ('gcash', 'maya', 'bank', 'cash')`),
  ],
);

// A flight or a stay on the trip. Read by the schedule when it opens, never copied into
// schedule_item. Bookings go with their trip. Flight times are wall-clock "HH:MM" exactly as
// typed, each with its airport's IANA zone, and are never converted when saved; a stay uses
// the trip's own clock (no zone stored).
export const booking = pgTable(
  "booking",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    tripId: text("trip_id")
      .notNull()
      .references(() => trip.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(), // "flight" | "stay"
    // The airline for a flight, the place name for a stay.
    name: text("name").notNull(),
    // Flight only.
    flightNumber: text("flight_number"),
    // An IATA code from the airport list, or null for "Other airport" (then the name is set).
    fromCode: text("from_code"),
    toCode: text("to_code"),
    fromName: text("from_name"),
    toName: text("to_name"),
    // IANA zones, flight only.
    fromZone: text("from_zone"),
    toZone: text("to_zone"),
    // The leaving day / check-in day, "YYYY-MM-DD".
    startDay: date("start_day", { mode: "string" }).notNull(),
    // "HH:MM". Required for a flight, optional for a stay.
    startTime: text("start_time"),
    // The landing day / check-out day, "YYYY-MM-DD".
    endDay: date("end_day", { mode: "string" }).notNull(),
    endTime: text("end_time"),
    // Stay only: the Google Maps link, or a typed address on older bookings (lib/web-link.ts).
    address: text("address"),
    reference: text("reference"),
    notes: text("notes"),
    // Whole units of the trip's currency. Null when left blank.
    pricePerPerson: integer("price_per_person"),
    // The trip's currency at the time the price was saved.
    priceCurrency: text("price_currency"),
    // No cascade from user, like idea.created_by: the account deletion story decides.
    createdBy: text("created_by")
      .notNull()
      .references(() => user.id),
    updatedBy: text("updated_by")
      .notNull()
      .references(() => user.id),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => /* @__PURE__ */ new Date())
      .notNull(),
  },
  (table) => [
    index("booking_tripId_idx").on(table.tripId),
    check("booking_kind_check", sql`${table.kind} in ('flight', 'stay')`),
    // A flight has a number, both zones, both times, and exactly one of code/name at each end.
    check(
      "booking_flight_check",
      sql`${table.kind} <> 'flight' or (
        ${table.flightNumber} is not null
        and ${table.fromZone} is not null and ${table.toZone} is not null
        and ${table.startTime} is not null and ${table.endTime} is not null
        and (${table.fromCode} is null) <> (${table.fromName} is null)
        and (${table.toCode} is null) <> (${table.toName} is null)
      )`,
    ),
    // A stay has no flight fields and checks out after it checks in.
    check(
      "booking_stay_check",
      sql`${table.kind} <> 'stay' or (
        ${table.flightNumber} is null
        and ${table.fromCode} is null and ${table.fromName} is null and ${table.fromZone} is null
        and ${table.toCode} is null and ${table.toName} is null and ${table.toZone} is null
        and ${table.endDay} > ${table.startDay}
      )`,
    ),
    check(
      "booking_time_format",
      sql`(${table.startTime} is null or ${table.startTime} ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$')
        and (${table.endTime} is null or ${table.endTime} ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$')`,
    ),
    check(
      "booking_price_pair",
      sql`(${table.pricePerPerson} is null) = (${table.priceCurrency} is null)`,
    ),
  ],
);

// One phone that gets notifications: the address its push service gave it and the keys to
// encrypt for it. No cascade from user: deleteAccount removes them.
export const pushPhone = pgTable(
  "push_phone",
  {
    id: text("id")
      .primaryKey()
      .default(sql`gen_random_uuid()::text`),
    userId: text("user_id")
      .notNull()
      .references(() => user.id),
    address: text("address").notNull().unique(),
    p256dh: text("p256dh").notNull(),
    auth: text("auth").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [index("push_phone_userId_idx").on(table.userId)],
);

// One person's switches, one per kind (NOTIFY_KINDS holds the same defaults). No row means
// the defaults. No cascade from user: deleteAccount removes it.
export const notifySetting = pgTable("notify_setting", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id),
  costs: boolean("costs").notNull().default(true),
  payments: boolean("payments").notNull().default(true),
  bookings: boolean("bookings").notNull().default(false),
  schedule: boolean("schedule").notNull().default(false),
  ideas: boolean("ideas").notNull().default(false),
  approvals: boolean("approvals").notNull().default(false),
  people: boolean("people").notNull().default(false),
  replies: boolean("replies").notNull().default(true),
  feedback: boolean("feedback").notNull().default(true),
});

// What someone sent the owner, and the owner's answer. Read and written through
// src/lib/feedback.ts. No cascade from user: deleteAccount removes it.
export const feedback = pgTable(
  "feedback",
  {
    id: text("id").primaryKey(), // made by the form, so that a double tap saves once
    userId: text("user_id")
      .notNull()
      .references(() => user.id),
    kind: text("kind").notNull(), // FEEDBACK_KINDS
    message: text("message").notNull(),
    screen: text("screen"), // FEEDBACK_SCREENS
    device: text("device"), // such as "Android, Chrome"
    status: text("status").notNull().default("new"), // FEEDBACK_STATUSES
    reply: text("reply"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    index("feedback_userId_createdAt_idx").on(table.userId, table.createdAt),
    check("feedback_kind_check", sql`${table.kind} in ('bug', 'suggestion')`),
    check("feedback_status_check", sql`${table.status} in ('new', 'planned', 'fixed', 'not-planned')`),
  ],
);

// When a trip last sent a round of a limited kind (at most one every 30 minutes).
export const notifyThrottle = pgTable(
  "notify_throttle",
  {
    tripId: text("trip_id")
      .notNull()
      .references(() => trip.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(), // "schedule" | "ideas"
    sentAt: timestamp("sent_at").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.tripId, table.kind] }),
    check("notify_throttle_kind_check", sql`${table.kind} in ('schedule', 'ideas')`),
  ],
);
