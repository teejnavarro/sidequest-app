import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getCurrentUserForPage } from "@/lib/current-user";
import { getTripForMember } from "@/lib/trips";
import { isTripOverAt } from "@/lib/trip-dates";
import { getBookingForMember } from "@/lib/bookings";
import { TaskBand, TaskBandLoading } from "@/components/task-band";
import { cardClass, primaryButton, screenClass, skeleton } from "@/components/ui";
import { DeleteBookingForm } from "./delete-form";

type Params = Promise<{ tripId: string; bookingId: string }>;

// This page sits outside the trip layout, so it checks for itself. A person outside the trip
// sees the same "not found" as for a booking that does not exist.
async function DeleteBookingContent({ params }: { params: Params }) {
  const { tripId, bookingId } = await params;
  const user = await getCurrentUserForPage();
  const [trip, booking] = await Promise.all([
    getTripForMember(tripId, user.id),
    getBookingForMember(tripId, bookingId, user.id),
  ]);
  if (!trip) notFound();
  if (isTripOverAt(trip, new Date())) redirect(`/trips/${trip.id}/bookings`);
  if (!booking) notFound();

  const name = booking.kind === "flight" ? `${booking.airline} ${booking.flightNumber}` : booking.name;

  return (
    <>
      <TaskBand backHref={`/trips/${trip.id}/bookings`} backLabel="Bookings" title="Delete booking" />
      <main className={screenClass}>
        <section className={`${cardClass} gap-4 px-5 py-6`} aria-labelledby="delete-title">
          <h2 id="delete-title" className="text-[19px] [overflow-wrap:anywhere]">
            Delete {name}?
          </h2>
          <p className="text-muted">
            It leaves the Bookings tab and the schedule for everyone. This can&apos;t be undone.
          </p>
          {booking.logged ? (
            <p className="text-muted">
              The cost logged from it moves to the trash and stops counting in balances. Anyone in the trip can put
              the cost back.
            </p>
          ) : null}
          <div className="grid gap-3">
            <Link
              href={`/trips/${trip.id}/bookings#booking-${booking.id}`}
              className={`${primaryButton} w-full`}
            >
              Keep booking
            </Link>
            <DeleteBookingForm tripId={trip.id} bookingId={booking.id} />
          </div>
        </section>
      </main>
    </>
  );
}

function DeleteBookingLoading() {
  return (
    <>
      <TaskBandLoading />
      <div className={screenClass} aria-hidden="true">
        <div className={`h-60 ${skeleton} rounded-card bg-chip`} />
      </div>
    </>
  );
}

export const metadata: Metadata = { title: "Delete booking | Sidequest" };

export default function DeleteBookingPage({
  params,
}: PageProps<"/trips/[tripId]/bookings/[bookingId]/delete">) {
  return (
    <Suspense fallback={<DeleteBookingLoading />}>
      <DeleteBookingContent params={params} />
    </Suspense>
  );
}
