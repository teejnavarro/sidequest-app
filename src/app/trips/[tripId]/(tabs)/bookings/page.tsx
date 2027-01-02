import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AirplaneTilt, Plus } from "@phosphor-icons/react/dist/ssr";
import { getCurrentUserForPage } from "@/lib/current-user";
import { getTripForMember } from "@/lib/trips";
import { listBookingsForMember } from "@/lib/bookings";
import { listScheduleForMember } from "@/lib/schedule";
import { isTripOverAt } from "@/lib/trip-dates";
import { tripEstimate } from "@/lib/trip-estimate";
import { EstimateCard } from "@/components/estimate-card";
import { BookingCard } from "@/components/booking-card";
import { PlanLockedNote } from "@/components/plan-locked-note";
import { FeedbackLine } from "@/components/feedback-line";
import { cardClass, primaryButton, screenClass, skeleton } from "@/components/ui";

export const metadata: Metadata = { title: "Bookings | Sidequest" };

// This page sits inside the trip layout, but that check does not protect it: it checks that
// the person is in the trip for itself.
async function BookingsContent({ params }: { params: Promise<{ tripId: string }> }) {
  const { tripId } = await params;
  const user = await getCurrentUserForPage();
  const trip = await getTripForMember(tripId, user.id);
  if (!trip) notFound();
  const locked = isTripOverAt(trip, new Date());

  const [bookings, schedule] = await Promise.all([
    listBookingsForMember(tripId, user.id),
    listScheduleForMember(tripId, user.id),
  ]);
  const estimate = (
    <EstimateCard
      estimate={tripEstimate({ currency: trip.currency, schedule, bookings })}
      currency={trip.currency}
    />
  );
  const note = locked ? <PlanLockedNote /> : null;
  const addButton = locked ? null : (
    <Link href={`/trips/${tripId}/bookings/new`} className={`${primaryButton} w-full`}>
      <Plus size={20} weight="bold" aria-hidden="true" />
      Add a booking
    </Link>
  );

  if (bookings.length === 0) {
    return (
      <main className={`${screenClass} flex-1`}>
        {note}
        {estimate}
        <section className={`${cardClass} justify-items-start gap-3 px-5 py-6`}>
          <span className="grid size-10 place-items-center rounded-full bg-blue-soft text-blue-text">
            <AirplaneTilt size={22} weight="bold" aria-hidden="true" />
          </span>
          <h2 className="text-[19px]">{locked ? "No bookings" : "No bookings yet"}</h2>
          {locked ? (
            <p>Nobody added a flight or stay to this trip.</p>
          ) : (
            <>
              <p>Flights and stays, so no one digs through the group chat at the airport.</p>
              <p className="text-[13px] text-muted">
                Add one and it shows up on the right day of the schedule.
              </p>
            </>
          )}
        </section>
        {addButton}
        <FeedbackLine from="bookings" />
      </main>
    );
  }

  return (
    <main className={`${screenClass} flex-1`}>
      {note}
      {estimate}
      {bookings.map((view) => (
        <BookingCard key={view.id} view={view} tripId={tripId} locked={locked} />
      ))}
      {addButton}
      <FeedbackLine from="bookings" />
    </main>
  );
}

function BookingsLoading() {
  return (
    <div className={`${screenClass} flex-1`} aria-hidden="true">
      <div className={`h-32 ${skeleton} rounded-card bg-chip`} />
      {[0, 1].map((n) => (
        <div key={n} className={`${cardClass} gap-3`}>
          <div className="flex items-center gap-3">
            <div className={`size-10 ${skeleton} rounded-full bg-chip`} />
            <div className={`h-5 w-40 ${skeleton} rounded-full bg-chip`} />
          </div>
          <div className={`h-24 ${skeleton} rounded-[14px] bg-chip`} />
          <div className={`h-4 w-1/2 ${skeleton} rounded-full bg-chip`} />
        </div>
      ))}
      <div className={`h-12 ${skeleton} rounded-full bg-chip`} />
    </div>
  );
}

export default function BookingsPage({ params }: PageProps<"/trips/[tripId]/bookings">) {
  return (
    <Suspense fallback={<BookingsLoading />}>
      <BookingsContent params={params} />
    </Suspense>
  );
}
