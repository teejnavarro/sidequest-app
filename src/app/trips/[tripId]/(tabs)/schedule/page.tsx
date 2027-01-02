import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CalendarPlus } from "@phosphor-icons/react/dist/ssr";
import { getCurrentUserForPage } from "@/lib/current-user";
import { getTripForMember } from "@/lib/trips";
import { listScheduleForMember, type ScheduleListItem } from "@/lib/schedule";
import { listBookingsForMember } from "@/lib/bookings";
import { mergeDay, scheduleRowsFor, type BookingRow } from "@/lib/booking-schedule";
import { tripDays } from "@/lib/schedule-options";
import { isTripOver, todayInZone } from "@/lib/trip-dates";
import { DragHandle } from "@/components/drag-handle";
import { SavedNote } from "@/components/offline/saved-note";
import { PlanLockedNote } from "@/components/plan-locked-note";
import { ScrollToToday } from "@/components/scroll-to-today";
import { BookingRowContent, bookingRowClass, ItemRowContent, itemRowClass } from "@/components/schedule-rows";
import { FeedbackLine } from "@/components/feedback-line";
import {
  cardClass,
  focusRing,
  primaryButton,
  screenClass,
  skeleton,
  softTag,
} from "@/components/ui";

export const metadata: Metadata = { title: "Schedule | Sidequest" };

// One row: when, what, and the quiet line under it. The row opens the Move page; the grip
// beside it drags the item to another day (left out when there is no other day to go to). With
// `locked` (the trip is over) the row is only text: nothing to open or drag.
function ItemRow({
  item,
  tripId,
  canDrag,
  locked,
}: {
  item: ScheduleListItem;
  tripId: string;
  canDrag: boolean;
  locked: boolean;
}) {
  const content = <ItemRowContent item={item} lastChangedBy={item.updatedBy.firstName} />;
  if (locked) {
    return (
      <li className="border-t border-line first:border-t-0">
        <div className={itemRowClass}>{content}</div>
      </li>
    );
  }
  return (
    <li data-drag-item className={`border-t border-line first:border-t-0 ${canDrag ? "grid grid-cols-[minmax(0,1fr)_auto]" : ""}`}>
      <Link
        href={`/trips/${tripId}/schedule/${item.id}/edit`}
        className={`${itemRowClass} ${focusRing}`}
      >
        {content}
      </Link>
      {canDrag ? <DragHandle tripId={tripId} itemId={item.id} day={item.day} /> : null}
    </li>
  );
}

// A booking's row: the same grid as an item, in a blue fill, opening the booking's card.
function BookingRowItem({ row, tripId }: { row: BookingRow; tripId: string }) {
  return (
    <li className="border-t border-line first:border-t-0">
      <Link href={`/trips/${tripId}/bookings#booking-${row.bookingId}`} className={`${bookingRowClass} ${focusRing}`}>
        <BookingRowContent row={row} />
      </Link>
    </li>
  );
}

// A day's card. With `dropDay`, items can be dropped on it. Today's card has a blue edge and a "Today" tag.
function DayCard({
  id,
  title,
  note,
  isToday = false,
  items,
  rows = [],
  tripId,
  dropDay,
  canDrag,
  locked,
}: {
  id?: string;
  title: string;
  note?: string;
  isToday?: boolean;
  items: ScheduleListItem[];
  rows?: BookingRow[];
  tripId: string;
  dropDay?: string;
  canDrag: boolean;
  locked: boolean;
}) {
  const entries = mergeDay(items, rows);
  return (
    <section
      id={id}
      aria-label={title}
      data-drop-day={dropDay}
      className={`${cardClass} gap-1 ${isToday ? "border-2 border-blue-text" : ""}`}
    >
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-[17px]">{title}</h2>
        {isToday ? <span className={softTag}>Today</span> : note ? <p className="text-[13px] text-muted">{note}</p> : null}
      </div>
      {entries.length > 0 ? (
        <ul>
          {entries.map((entry) =>
            entry.type === "item" ? (
              <ItemRow key={entry.item.id} item={entry.item} tripId={tripId} canDrag={canDrag} locked={locked} />
            ) : (
              <BookingRowItem key={entry.row.key} row={entry.row} tripId={tripId} />
            ),
          )}
        </ul>
      ) : (
        <p className="py-1 text-sm text-muted">Nothing planned yet.</p>
      )}
    </section>
  );
}

// This page sits inside the trip layout, but that check does not protect it: it checks that
// the person is in the trip for itself. "Today" is the trip's own day, worked out in the
// trip's time zone after the session is read.
async function ScheduleContent({ params }: { params: Promise<{ tripId: string }> }) {
  const { tripId } = await params;
  const user = await getCurrentUserForPage();
  const trip = await getTripForMember(tripId, user.id);
  if (!trip) notFound();

  const [items, bookings] = await Promise.all([
    listScheduleForMember(tripId, user.id),
    listBookingsForMember(tripId, user.id),
  ]);
  const days = tripDays(trip.startDate, trip.endDate);
  const bookingRows = scheduleRowsFor(
    bookings,
    trip.timeZone,
    days.map((day) => day.day),
  );
  const today = todayInZone(trip.timeZone, new Date());
  const locked = isTripOver(trip.endDate, today);
  const todayIsTripDay = days.some((day) => day.day === today);
  const tripDaySet = new Set(days.map((day) => day.day));
  const needsNewDay = items.filter((item) => !tripDaySet.has(item.day));

  return (
    <main className={`${screenClass} flex-1`}>
      {locked ? <PlanLockedNote /> : <SavedNote tripId={tripId} />}
      {days.map((day) => (
        <DayCard
          key={day.day}
          id={`day-${day.day}`}
          title={day.label}
          note={`Day ${day.number}`}
          isToday={day.day === today}
          items={items.filter((item) => item.day === day.day)}
          rows={bookingRows.filter((row) => row.day === day.day)}
          tripId={tripId}
          dropDay={locked ? undefined : day.day}
          canDrag={days.length > 1}
          locked={locked}
        />
      ))}
      {needsNewDay.length > 0 ? <DayCard title="Needs a new day" items={needsNewDay} tripId={tripId} canDrag locked={locked} /> : null}

      {locked ? null : (
        <Link href={`/trips/${tripId}/schedule/add`} className={`${primaryButton} w-full`}>
          <CalendarPlus size={20} weight="bold" aria-hidden="true" />
          Add to schedule
        </Link>
      )}
      {todayIsTripDay ? <ScrollToToday day={today} /> : null}
      <FeedbackLine from="schedule" />
    </main>
  );
}

function ScheduleLoading() {
  return (
    <div className={`${screenClass} flex-1`} aria-hidden="true">
      {[0, 1, 2].map((n) => (
        <div key={n} className={`${cardClass} gap-3`}>
          <div className="flex items-baseline justify-between">
            <div className={`h-5 w-28 ${skeleton} rounded-full bg-chip`} />
            <div className={`h-4 w-12 ${skeleton} rounded-full bg-chip`} />
          </div>
          <div className={`h-4 w-2/3 ${skeleton} rounded-full bg-chip`} />
          <div className={`h-4 w-1/2 ${skeleton} rounded-full bg-chip`} />
        </div>
      ))}
      <div className={`h-12 ${skeleton} rounded-full bg-chip`} />
    </div>
  );
}

export default function SchedulePage({ params }: PageProps<"/trips/[tripId]/schedule">) {
  return (
    <Suspense fallback={<ScheduleLoading />}>
      <ScheduleContent params={params} />
    </Suspense>
  );
}
