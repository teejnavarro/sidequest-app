import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getCurrentUserForPage } from "@/lib/current-user";
import { getBookingForMember } from "@/lib/bookings";
import { getNewCostDefaults } from "@/lib/costs";
import { getTripForMember, listCostPeople } from "@/lib/trips";
import { bookingTitle, costPeople, costValuesFromBooking, defaultCostValues } from "@/lib/cost-form-state";
import { todayInZone } from "@/lib/trip-dates";
import { CostForm } from "@/components/cost-form";
import { TaskBand, TaskBandLoading } from "@/components/task-band";
import { cardClass, screenClass, skeleton } from "@/components/ui";

// This page sits outside the trip layout, so it checks for itself that the person is in the
// trip, and reads its data inside its own Suspense boundary. The cost's id is made here, after
// the session is read, so a double tap on Save sends the same id twice and saves once.
async function LogCostContent({
  params,
  searchParams,
}: {
  params: Promise<{ tripId: string }>;
  searchParams: Promise<{ booking?: string | string[] }>;
}) {
  const { tripId } = await params;
  const { booking: bookingParam } = await searchParams;
  const user = await getCurrentUserForPage();
  const trip = await getTripForMember(tripId, user.id);
  if (!trip) notFound();

  const [members, defaults] = await Promise.all([
    listCostPeople(tripId, user.id, null),
    getNewCostDefaults(tripId, user.id),
  ]);
  const people = costPeople(members, user.id);
  const fromBooking =
    typeof bookingParam === "string" ? await getBookingForMember(tripId, bookingParam, user.id) : null;
  const filled = fromBooking
    ? costValuesFromBooking(fromBooking, { currency: trip.currency, peopleCount: people.length })
    : null;
  const baseValues = defaultCostValues({
    people,
    today: todayInZone(trip.timeZone, new Date()),
    tripStart: trip.startDate,
    defaults,
  });
  // A filled amount is in the trip's currency, not the one last used, and that rate no longer applies.
  const values = filled
    ? {
        ...baseValues,
        description: filled.description,
        amount: filled.amount,
        category: filled.category,
        ...(filled.amount !== "" ? { currency: trip.currency, rate: "" } : {}),
      }
    : baseValues;

  return (
    <>
      <TaskBand
        backHref={fromBooking ? `/trips/${trip.id}/bookings` : `/trips/${trip.id}/costs`}
        backLabel={fromBooking ? "Bookings" : trip.name}
        title="Log a cost"
      />
      <main className={screenClass}>
        <div className={`${cardClass} gap-4`}>
          {/* Next keeps this page's form between visits and ignores ?booking=, so the key starts a fresh form for
              another booking or changed values. Never key on costId: it is new on every render and would wipe a review. */}
          <CostForm
            key={fromBooking && filled ? `${fromBooking.id}|${filled.description}|${filled.amount}` : "new"}
            mode="new"
            tripId={trip.id}
            costId={crypto.randomUUID()}
            currency={trip.currency}
            people={people}
            values={values}
            updatedAt=""
            booking={fromBooking ? { id: fromBooking.id, kind: fromBooking.kind, title: bookingTitle(fromBooking) } : null}
            amountHelp={filled?.help ?? null}
          />
        </div>
      </main>
    </>
  );
}

function LogCostLoading() {
  return (
    <>
      <TaskBandLoading />
      <div className={screenClass} aria-hidden="true">
        <div className={`h-[640px] ${skeleton} rounded-card bg-chip`} />
      </div>
    </>
  );
}

export const metadata: Metadata = { title: "Log a cost | Sidequest" };

export default function LogCostPage({ params, searchParams }: PageProps<"/trips/[tripId]/costs/new">) {
  return (
    <Suspense fallback={<LogCostLoading />}>
      <LogCostContent params={params} searchParams={searchParams} />
    </Suspense>
  );
}
