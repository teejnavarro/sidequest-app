import { CheckCircle, MapPin, WifiSlash } from "@phosphor-icons/react/dist/ssr";
import { Band } from "@/components/band";
import { MessageCard } from "@/components/offline/message-card";
import { RouteLine } from "@/components/route-line";
import { cardClass, pressCard, screenBase, softTag } from "@/components/ui";
import type { StoredRecord } from "@/lib/offline/store";
import { dayLabel } from "@/lib/schedule-options";
import { todayInZone, tripTimeLabel } from "@/lib/trip-dates";

// "My trips" with no internet: the trips saved on this phone.
export function OfflineTrips({ records, now }: { records: StoredRecord[]; now: Date }) {
  const trips = records.map((record) => record.trip).sort((a, b) => a.startDate.localeCompare(b.startDate));
  return (
    <>
      <Band lift>
        <h1 className="text-[30px]">My trips</h1>
      </Band>
      <main className={`${screenBase} -mt-5`}>
        {trips.length === 0 ? (
          <MessageCard
            icon={<WifiSlash size={22} weight="bold" aria-hidden="true" />}
            title="No trips to show yet"
            text="Open a trip once while you have internet. After that, you can see it here even without internet."
          />
        ) : (
          <>
            {trips.map((trip) => (
                <a key={trip.id} href={`/trips/${trip.id}/schedule`} className={`${cardClass} ${pressCard}`}>
                  <span className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
                    <h2 className="min-w-0 text-[19px] wrap-anywhere">{trip.name}</h2>
                    <span className={softTag}>
                      {tripTimeLabel(trip.startDate, trip.endDate, todayInZone(trip.timeZone, now))}
                    </span>
                  </span>
                  {trip.destination ? (
                    <p className="flex items-start gap-1.5 text-[13px] text-muted">
                      <MapPin size={16} weight="bold" aria-hidden="true" className="mt-0.5 shrink-0" />
                      <span className="min-w-0 wrap-anywhere">{trip.destination}</span>
                    </p>
                  ) : null}
                  <RouteLine start={dayLabel(trip.startDate)} end={dayLabel(trip.endDate)} />
                  <span className="flex items-center gap-1.5 text-[13px] font-bold text-blue-text">
                    <CheckCircle size={16} weight="bold" aria-hidden="true" />
                    Saved on this phone
                  </span>
                </a>
            ))}
            <p className="text-center text-[13px] text-muted">
              You need internet to see past trips, and trips you haven&apos;t opened on this phone.
            </p>
          </>
        )}
      </main>
    </>
  );
}
