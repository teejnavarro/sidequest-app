import { Airplane } from "@phosphor-icons/react/dist/ssr";
import type { FlightEnd, FlightFacts, StayFacts } from "@/lib/booking-view";
import { dayLabel } from "@/lib/schedule-options";
import { durationLabel } from "@/lib/zoned-time";

// The parts of a booking's card that the Bookings tab and the no-internet screen both draw.
// No server-only code and no next/link here: they also run in the browser.

const DAY_MS = 86_400_000;

// A 40px soft blue circle holding the kind's icon, then the bold title and a muted line.
export function BookingHeader({
  icon,
  title,
  line,
}: {
  icon: React.ReactNode;
  title: string;
  line: string | null;
}) {
  return (
    <div className="grid grid-cols-[40px_minmax(0,1fr)] items-center gap-x-3">
      <span className="grid size-10 place-items-center rounded-full bg-blue-soft text-blue-text">
        {icon}
      </span>
      <h2 className="font-display text-[17px] leading-tight wrap-anywhere">{title}</h2>
      {line ? <p className="col-start-2 text-[13px] whitespace-pre-line text-muted wrap-anywhere">{line}</p> : null}
    </div>
  );
}

// One end of the route: the airport, the time as printed, and whose clock it is.
function End({ end, plusDays, right }: { end: FlightEnd; plusDays: number; right?: boolean }) {
  return (
    <div className={`grid min-w-0 content-start ${right ? "text-right" : ""}`}>
      <span className="font-display text-2xl leading-[1.1] font-bold tracking-wide wrap-anywhere">
        {end.label}
      </span>
      <span className="text-[17px] leading-tight font-bold tabular-nums">
        {end.time}
        {plusDays > 0 ? (
          <small className="ml-1 text-[11px] text-blue-text">+{plusDays}</small>
        ) : null}
      </span>
      <span className="text-xs text-muted wrap-anywhere">{end.place} time</span>
    </div>
  );
}

export function RoutePanel({ view }: { view: FlightFacts }) {
  const plusDays = Math.round((Date.parse(view.to.day) - Date.parse(view.from.day)) / DAY_MS);
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-start gap-x-2.5 rounded-[14px] bg-chip p-3">
      <End end={view.from} plusDays={0} />
      <div className="grid min-w-16 justify-items-center gap-0.5 pt-1.5 text-xs font-bold text-blue-text">
        <span>{durationLabel(view.durationMinutes)}</span>
        <span aria-hidden="true" className="relative my-2 block w-full border-t-2 border-dashed border-blue-text">
          <Airplane
            size={18}
            weight="bold"
            className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 bg-chip px-0.5 text-pin"
          />
        </span>
      </div>
      <End end={view.to} plusDays={plusDays} right />
    </div>
  );
}

// "Sat, May 8 · 14:00", or the day alone when no time was given.
const dayAndTime = (day: string, time: string | null) =>
  time ? `${dayLabel(day)} · ${time}` : dayLabel(day);

export function StayPanel({ view, nights = true }: { view: StayFacts; nights?: boolean }) {
  return (
    <div className="grid grid-cols-2 gap-x-2.5 gap-y-2 rounded-[14px] bg-chip p-3">
      <div className="min-w-0">
        <p className="text-xs text-muted">Check-in</p>
        <p className="font-bold wrap-anywhere">{dayAndTime(view.checkIn.day, view.checkIn.time)}</p>
      </div>
      <div className="min-w-0">
        <p className="text-xs text-muted">Check-out</p>
        <p className="font-bold wrap-anywhere">{dayAndTime(view.checkOut.day, view.checkOut.time)}</p>
      </div>
      {nights ? (
        <p className="col-span-2 text-xs font-bold text-blue-text">
          {view.nights} {view.nights === 1 ? "night" : "nights"}
        </p>
      ) : null}
    </div>
  );
}

// The muted line under a flight's title: its day, or both days when it lands on another.
export const flightDays = ({ from, to }: FlightFacts) =>
  from.day === to.day ? dayLabel(from.day) : `${dayLabel(from.day)} → ${dayLabel(to.day)}`;
