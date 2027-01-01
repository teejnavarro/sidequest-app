import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getCurrentUserForPage } from "@/lib/current-user";
import { getTripForMember } from "@/lib/trips";
import { isTripOverAt } from "@/lib/trip-dates";
import { emptyBookingValues } from "@/lib/booking-form-state";
import { timeZonePlace } from "@/lib/trip-options";
import { BookingForm } from "@/components/booking-form";
import { TaskBand, TaskBandLoading } from "@/components/task-band";
import { cardClass, focusRing, screenClass, skeleton } from "@/components/ui";

type SearchParams = Promise<{ [key: string]: string | string[] | undefined }>;

// The two kinds are real links (?kind=flight and ?kind=stay), drawn as one round switch.
function KindSwitch({ tripId, kind }: { tripId: string; kind: "flight" | "stay" }) {
  const base = `/trips/${tripId}/bookings/new`;
  const item = (selected: boolean) =>
    `grid min-h-11 place-items-center rounded-full text-sm font-bold ${focusRing} ${
      selected ? "bg-card text-ink" : "text-muted"
    }`;
  return (
    <nav aria-label="What are you adding?" className="grid grid-cols-2 rounded-full bg-chip p-1">
      <Link href={`${base}?kind=flight`} aria-current={kind === "flight" ? "page" : undefined} className={item(kind === "flight")}>
        Flight
      </Link>
      <Link href={`${base}?kind=stay`} aria-current={kind === "stay" ? "page" : undefined} className={item(kind === "stay")}>
        Stay
      </Link>
    </nav>
  );
}

// This page sits outside the trip layout, so it checks for itself that the person is in the
// trip, and reads its data inside its own Suspense boundary.
async function AddBookingContent({
  params,
  searchParams,
}: {
  params: Promise<{ tripId: string }>;
  searchParams: SearchParams;
}) {
  const { tripId } = await params;
  const { kind: kindParam } = await searchParams;
  const user = await getCurrentUserForPage();
  const trip = await getTripForMember(tripId, user.id);
  if (!trip) notFound();
  if (isTripOverAt(trip, new Date())) redirect(`/trips/${trip.id}/bookings`);

  const kind = kindParam === "stay" ? "stay" : "flight";

  return (
    <>
      <TaskBand backHref={`/trips/${trip.id}/bookings`} backLabel="Bookings" title="Add a booking" />
      <main className={screenClass}>
        <div className={`${cardClass} gap-5`}>
          <KindSwitch tripId={trip.id} kind={kind} />
          <BookingForm
            key={kind}
            mode="create"
            tripId={trip.id}
            currency={trip.currency}
            place={timeZonePlace(trip.timeZone)}
            tripStart={trip.startDate}
            tripEnd={trip.endDate}
            values={{ ...emptyBookingValues, kind }}
          />
        </div>
      </main>
    </>
  );
}

function AddBookingLoading() {
  return (
    <>
      <TaskBandLoading />
      <div className={screenClass} aria-hidden="true">
        <div className={`h-[640px] ${skeleton} rounded-card bg-chip`} />
      </div>
    </>
  );
}

export const metadata: Metadata = { title: "Add a booking | Sidequest" };

export default function AddBookingPage({
  params,
  searchParams,
}: PageProps<"/trips/[tripId]/bookings/new">) {
  return (
    <Suspense fallback={<AddBookingLoading />}>
      <AddBookingContent params={params} searchParams={searchParams} />
    </Suspense>
  );
}
