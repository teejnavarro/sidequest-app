import { LockSimple } from "@phosphor-icons/react/dist/ssr";
import { InfoNote } from "@/components/info-note";
import { TaskBand } from "@/components/task-band";
import { screenClass } from "@/components/ui";
import { firstNameOf } from "@/lib/display-name";
import { formatTripRange } from "@/lib/trip-dates";
import { currencyLabel, timeZoneFullLabel } from "@/lib/trip-options";
import type { TripDetails } from "@/lib/trips";
import { LastDayForm } from "./last-day-form";

// What Edit trip shows once the trip is over: the details to read, and for the owner the last
// day to move. `children` are the page's usual ways out (delete or leave).
export function TripSettings({
  trip,
  isOwner,
  children,
}: {
  trip: TripDetails;
  isOwner: boolean;
  children: React.ReactNode;
}) {
  const rows = [
    ["Trip name", trip.name],
    ["Where", trip.destination],
    ["Dates", formatTripRange(trip.startDate, trip.endDate)],
    ["Time zone", timeZoneFullLabel(trip.timeZone)],
    ["Main currency", currencyLabel(trip.currency)],
  ].filter(([, value]) => value);
  const who = isOwner
    ? "You can still move its last day."
    : `Only ${firstNameOf(trip.ownerName)}, who owns it, can move its last day.`;

  return (
    <>
      <TaskBand backHref={`/trips/${trip.id}/schedule`} backLabel={trip.name} title="Trip settings" />
      <main className={screenClass}>
        <InfoNote icon={LockSimple}>{`This trip is over, so its details can't be changed. ${who}`}</InfoNote>
        <dl className="min-w-0 rounded-card border border-line bg-card px-5 py-3">
          {rows.map(([label, value]) => (
            <div key={label} className="flex min-h-11 items-start justify-between gap-3 border-t border-line py-2 first:border-t-0">
              <dt className="shrink-0 text-[13px] text-muted">{label}</dt>
              <dd className="min-w-0 text-right font-bold wrap-anywhere">{value}</dd>
            </div>
          ))}
        </dl>
        {/* Keyed by the day: a kept page would otherwise hold the old value in the box. */}
        {isOwner ? <LastDayForm key={trip.endDate} tripId={trip.id} endDate={trip.endDate} /> : null}
        {children}
      </main>
    </>
  );
}
