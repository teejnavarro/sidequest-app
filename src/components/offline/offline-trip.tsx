import {
  AirplaneTilt,
  Bed,
  CaretLeft,
  Lightbulb,
  LockSimple,
  MapPin,
  Ticket,
} from "@phosphor-icons/react/dist/ssr";
import { Band } from "@/components/band";
import { BookingHeader, flightDays, RoutePanel, StayPanel } from "@/components/booking-panels";
import { CopyButton } from "@/components/copy-button";
import { GlidePill } from "@/components/glide-pill";
import { MessageCard } from "@/components/offline/message-card";
import { OfflineCosts } from "@/components/offline/offline-costs";
import { BookingRowContent, bookingRowClass, ItemRowContent, itemRowClass } from "@/components/schedule-rows";
import { tabBarClass, tabClass, TABS } from "@/components/trip-tabs";
import { amberTag, cardClass, linkClass, screenClass, softTag } from "@/components/ui";
import { mergeDay, scheduleRowsFor, type BookingRow } from "@/lib/booking-schedule";
import { bookingTitle } from "@/lib/cost-form-state";
import type { StoredRecord } from "@/lib/offline/store";
import type { BookingFacts } from "@/lib/booking-view";
import type { SavedItem, StoredTrip } from "@/lib/saved-copy-shape";
import { tripDays } from "@/lib/schedule-options";
import { formatTripRange, todayInZone, tripTimeLabel } from "@/lib/trip-dates";
import { timeZoneLabel, timeZoneOffset } from "@/lib/trip-options";

// One saved trip, for reading: nothing to add, edit or delete, and every link loads a page, so
// each tap tries the internet again. No client-side navigation here.

export type Tab = (typeof TABS)[number]["slug"];

function Header({ trip, now }: { trip: StoredTrip; now: Date }) {
  const range = formatTripRange(trip.startDate, trip.endDate);
  const zone = trip.destination
    ? (timeZoneOffset(trip.timeZone, trip.startDate) ?? timeZoneLabel(trip.timeZone, trip.startDate))
    : timeZoneLabel(trip.timeZone, trip.startDate);
  return (
    <div className="md:order-[-2]">
      <Band>
        {/* A plain link on purpose: a page load tries the internet again. */}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a href="/trips" className={`${linkClass} justify-self-start text-band-muted! no-underline focus-visible:outline-on-band`}>
          <CaretLeft size={20} weight="bold" aria-hidden="true" />
          My trips
        </a>
        <h1 className="text-[30px] wrap-anywhere">{trip.name}</h1>
        <p className="flex items-start gap-1.5 text-[15px] text-band-muted">
          {trip.destination ? <MapPin size={18} weight="bold" aria-hidden="true" className="mt-0.5 shrink-0" /> : null}
          <span className="min-w-0 wrap-anywhere">
            {trip.destination ? `${trip.destination} · ${range} · ${zone}` : `${range} · ${zone}`}
          </span>
        </p>
        <p className="mt-1 justify-self-start">
          <span className={amberTag}>{tripTimeLabel(trip.startDate, trip.endDate, todayInZone(trip.timeZone, now))}</span>
        </p>
      </Band>
    </div>
  );
}

function TabBar({ tripId, tab }: { tripId: string; tab: Tab }) {
  return (
    <nav aria-label="Trip sections" className={tabBarClass}>
      <GlidePill index={TABS.findIndex((entry) => entry.slug === tab)} className="p-1.5 md:p-0" />
      {TABS.map(({ slug, label, column, Icon }) => (
        <a key={slug} href={`/trips/${tripId}/${slug}`} aria-current={slug === tab ? "page" : undefined} className={tabClass(column, slug === tab)}>
          <Icon size={22} weight={slug === tab ? "fill" : "bold"} aria-hidden="true" />
          {label}
        </a>
      ))}
    </nav>
  );
}

function QuietNote() {
  return (
    <p className="flex items-start gap-2.5 rounded-field bg-chip px-3 py-2.5 text-[13px]">
      <LockSimple size={18} weight="bold" aria-hidden="true" className="mt-px shrink-0 text-blue-text" />
      <span>You can still see your trip. To add or change something, wait until you have internet again.</span>
    </p>
  );
}

function DayCard({
  title,
  note,
  isToday = false,
  items,
  rows = [],
}: {
  title: string;
  note?: string;
  isToday?: boolean;
  items: SavedItem[];
  rows?: BookingRow[];
}) {
  const entries = mergeDay(items, rows);
  return (
    // Important: otherwise the card's own line color wins and today's blue edge doesn't show.
    <section aria-label={title} className={`${cardClass} gap-1 ${isToday ? "border-2 border-blue-text!" : ""}`}>
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-[17px]">{title}</h2>
        {isToday ? <span className={softTag}>Today</span> : note ? <p className="text-[13px] text-muted">{note}</p> : null}
      </div>
      {entries.length > 0 ? (
        <ul>
          {entries.map((entry) => (
            <li key={entry.type === "item" ? entry.item.id : entry.row.key} className="border-t border-line first:border-t-0">
              {entry.type === "item" ? (
                <div className={itemRowClass}>
                  <ItemRowContent item={entry.item} lastChangedBy={entry.item.lastChangedBy} />
                </div>
              ) : (
                <div className={bookingRowClass}>
                  <BookingRowContent row={entry.row} />
                </div>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="py-1 text-sm text-muted">Nothing planned yet.</p>
      )}
    </section>
  );
}

function Schedule({ trip, now }: { trip: StoredTrip; now: Date }) {
  const days = tripDays(trip.startDate, trip.endDate);
  const dayList = days.map((day) => day.day);
  // A stay's address is on Bookings, not on its check-in row.
  const rows = scheduleRowsFor(trip.bookings, trip.timeZone, dayList).map((row) =>
    row.kind === "stay" ? { ...row, detail: null } : row,
  );
  const today = todayInZone(trip.timeZone, now);
  const needsNewDay = trip.schedule.filter((item) => !dayList.includes(item.day));
  return (
    <>
      <QuietNote />
      {days.map((day) => (
        <DayCard
          key={day.day}
          title={day.label}
          note={`Day ${day.number}`}
          isToday={day.day === today}
          items={trip.schedule.filter((item) => item.day === day.day)}
          rows={rows.filter((row) => row.day === day.day)}
        />
      ))}
      {needsNewDay.length > 0 ? <DayCard title="Needs a new day" items={needsNewDay} /> : null}
    </>
  );
}

// Where a stay is, in words: there is no map without internet.
function Place({ stay }: { stay: Extract<BookingFacts, { kind: "stay" }> }) {
  if (stay.address === null && stay.link === null) return null;
  return (
    <div className="grid min-w-0 gap-0.5">
      {stay.address !== null ? (
        <>
          <p className="text-[13px] text-muted">Address</p>
          <p className="font-bold wrap-anywhere">{stay.address}</p>
        </>
      ) : (
        <p className="font-bold wrap-anywhere">{stay.name}</p>
      )}
      <p className="text-[13px] text-muted">You need internet to see the map.</p>
    </div>
  );
}

function BookingCard({ booking }: { booking: BookingFacts }) {
  const title = bookingTitle(booking);
  const Icon = booking.kind === "flight" ? AirplaneTilt : Bed;
  return (
    <section aria-label={title} className={`${cardClass} gap-3`}>
      <BookingHeader
        icon={<Icon size={22} weight="bold" aria-hidden="true" />}
        title={title}
        line={booking.kind === "flight" ? flightDays(booking) : `${booking.nights} ${booking.nights === 1 ? "night" : "nights"}`}
      />
      {booking.kind === "flight" ? (
        <RoutePanel view={booking} />
      ) : (
        <>
          <StayPanel view={booking} nights={false} />
          <Place stay={booking} />
        </>
      )}
      {booking.reference ? (
        <div className="grid min-h-8 grid-cols-[20px_minmax(0,1fr)_auto] items-center gap-2 text-sm">
          <Ticket size={17} weight="bold" aria-hidden="true" className="text-blue-text" />
          <span>
            Booking ref <b className="tabular-nums wrap-anywhere">{booking.reference}</b>
          </span>
          <CopyButton text={booking.reference} label="booking reference" />
        </div>
      ) : null}
      {booking.notes ? <p className="text-[13px] whitespace-pre-line text-muted wrap-anywhere">{booking.notes}</p> : null}
    </section>
  );
}

function Bookings({ trip }: { trip: StoredTrip }) {
  return (
    <>
      <QuietNote />
      {trip.bookings.length === 0 ? (
        <MessageCard
          icon={<AirplaneTilt size={22} weight="bold" aria-hidden="true" />}
          title="No bookings yet"
          text="Flights and stays, so no one digs through the group chat at the airport."
          retry={false}
        />
      ) : (
        trip.bookings.map((booking) => <BookingCard key={booking.id} booking={booking} />)
      )}
    </>
  );
}

export function OfflineTrip({ record, tab, now }: { record: StoredRecord; tab: Tab; now: Date }) {
  const { trip } = record;
  return (
    <>
      <Header trip={trip} now={now} />
      <main className={`${screenClass} flex-1`}>
        {tab === "schedule" ? <Schedule trip={trip} now={now} /> : null}
        {tab === "bookings" ? <Bookings trip={trip} /> : null}
        {tab === "costs" ? <OfflineCosts record={record} /> : null}
        {tab === "ideas" ? (
          <MessageCard
            icon={<Lightbulb size={22} weight="bold" aria-hidden="true" />}
            title="You need internet to see ideas"
            text="You can still see your schedule, bookings and payment details."
          />
        ) : null}
      </main>
      <TabBar tripId={trip.id} tab={tab} />
    </>
  );
}
