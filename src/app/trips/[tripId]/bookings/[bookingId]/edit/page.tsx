import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getCurrentUserForPage } from "@/lib/current-user";
import { getTripForMember } from "@/lib/trips";
import { isTripOverAt } from "@/lib/trip-dates";
import { getBookingForMember } from "@/lib/bookings";
import { valuesFromBooking } from "@/lib/booking-form-state";
import { timeZonePlace } from "@/lib/trip-options";
import { BookingForm } from "@/components/booking-form";
import { TaskBand, TaskBandLoading } from "@/components/task-band";
import { cardClass, linkClass, screenClass, skeleton } from "@/components/ui";

type Params = Promise<{ tripId: string; bookingId: string }>;

// This page sits outside the trip layout, so it checks for itself. A person outside the trip
// sees the same "not found" as for a booking that does not exist.
async function EditBookingContent({ params }: { params: Params }) {
  const { tripId, bookingId } = await params;
  const user = await getCurrentUserForPage();
  const [trip, booking] = await Promise.all([
    getTripForMember(tripId, user.id),
    getBookingForMember(tripId, bookingId, user.id),
  ]);
  if (!trip) notFound();
  if (isTripOverAt(trip, new Date())) redirect(`/trips/${trip.id}/bookings`);
  if (!booking) notFound();

  return (
    <>
      <TaskBand backHref={`/trips/${trip.id}/bookings`} backLabel="Bookings" title="Edit booking" />
      <main className={screenClass}>
        <div className={`${cardClass} gap-4`}>
          <BookingForm
            mode="edit"
            tripId={trip.id}
            bookingId={booking.id}
            currency={trip.currency}
            place={timeZonePlace(trip.timeZone)}
            tripStart={trip.startDate}
            tripEnd={trip.endDate}
            values={valuesFromBooking(booking)}
          />
        </div>
        <Link
          href={`/trips/${trip.id}/bookings/${booking.id}/delete`}
          className={`${linkClass} justify-self-start text-owe`}
        >
          Delete booking
        </Link>
      </main>
    </>
  );
}

function EditBookingLoading() {
  return (
    <>
      <TaskBandLoading />
      <div className={screenClass} aria-hidden="true">
        <div className={`h-[640px] ${skeleton} rounded-card bg-chip`} />
      </div>
    </>
  );
}

export const metadata: Metadata = { title: "Edit booking | Sidequest" };

export default function EditBookingPage({
  params,
}: PageProps<"/trips/[tripId]/bookings/[bookingId]/edit">) {
  return (
    <Suspense fallback={<EditBookingLoading />}>
      <EditBookingContent params={params} />
    </Suspense>
  );
}
