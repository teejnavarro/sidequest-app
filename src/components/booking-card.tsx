import Link from "next/link";
import {
  Airplane,
  AirplaneTilt,
  Bed,
  CaretRight,
  CheckCircle,
  Coins,
  MapTrifold,
  PencilSimple,
  Receipt,
  Ticket,
} from "@phosphor-icons/react/dist/ssr";
import { CopyButton } from "@/components/copy-button";
import { cardClass, smallQuietButton } from "@/components/ui";
import type { BookingView, FlightEnd } from "@/lib/booking-view";
import { bookingTitle } from "@/lib/cost-form-state";
import { formatCost } from "@/lib/idea-options";
import { formatMoney } from "@/lib/money";
import { dayLabel } from "@/lib/schedule-options";
import { durationLabel } from "@/lib/zoned-time";

const DAY_MS = 86_400_000;

// A 40px soft blue circle holding the kind's icon, then the bold title and a muted line.
function Header({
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

function RoutePanel({ view }: { view: Extract<BookingView, { kind: "flight" }> }) {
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

function StayPanel({ view }: { view: Extract<BookingView, { kind: "stay" }> }) {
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
      <p className="col-span-2 text-xs font-bold text-blue-text">
        {view.nights} {view.nights === 1 ? "night" : "nights"}
      </p>
    </div>
  );
}

// A booking on the Bookings tab. The id lets the schedule link straight to it.
export function BookingCard({ view, tripId }: { view: BookingView; tripId: string }) {
  const isFlight = view.kind === "flight";
  const title = bookingTitle(view);
  const line = isFlight
    ? view.from.day === view.to.day
      ? dayLabel(view.from.day)
      : `${dayLabel(view.from.day)} → ${dayLabel(view.to.day)}`
    : view.address;
  const address = view.kind === "stay" ? view.address : null;

  return (
    <section id={`booking-${view.id}`} aria-label={title} className={`${cardClass} scroll-mt-4 gap-3`}>
      <Header
        icon={
          isFlight ? (
            <AirplaneTilt size={22} weight="bold" aria-hidden="true" />
          ) : (
            <Bed size={22} weight="bold" aria-hidden="true" />
          )
        }
        title={title}
        line={line}
      />

      {view.kind === "flight" ? <RoutePanel view={view} /> : <StayPanel view={view} />}

      {address ? (
        <div className="flex flex-wrap gap-2">
          <CopyButton text={address} label="address" />
          <a
            href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`}
            target="_blank"
            rel="noopener noreferrer"
            className={smallQuietButton}
          >
            <MapTrifold size={18} weight="bold" aria-hidden="true" />
            Open in Maps
          </a>
        </div>
      ) : null}

      {view.reference || view.pricePerPerson !== null ? (
        <div className="grid gap-1.5 text-sm">
          {view.reference ? (
            <div className="grid min-h-8 grid-cols-[20px_minmax(0,1fr)_auto] items-center gap-2">
              <Ticket size={17} weight="bold" aria-hidden="true" className="text-blue-text" />
              <span>
                Booking ref <b className="tabular-nums wrap-anywhere">{view.reference}</b>
              </span>
              <CopyButton text={view.reference} label="booking reference" />
            </div>
          ) : null}
          {view.pricePerPerson !== null && view.priceCurrency ? (
            <div className="grid min-h-8 grid-cols-[20px_minmax(0,1fr)] items-center gap-2">
              <Coins size={17} weight="bold" aria-hidden="true" className="text-blue-text" />
              <span>
                About <b className="tabular-nums">{formatCost(view.pricePerPerson, view.priceCurrency)}</b> each
              </span>
            </div>
          ) : null}
        </div>
      ) : null}

      <p className="text-[13px] whitespace-pre-line text-muted wrap-anywhere">
        {view.notes ? `${view.notes} · ` : ""}Last changed by {view.updatedBy}
      </p>

      {view.logged ? (
        <div className="grid min-h-8 grid-cols-[20px_minmax(0,1fr)_auto] items-center gap-2 text-sm">
          <CheckCircle size={17} weight="fill" aria-hidden="true" className="text-owed" />
          <span className="wrap-anywhere">
            Logged in Costs: <b className="tabular-nums">{formatMoney(view.logged.amount, view.logged.currency)}</b>, paid by{" "}
            {view.logged.paidBy.isYou ? "you" : view.logged.paidBy.firstName}
          </span>
          <Link href={`/trips/${tripId}/costs/${view.logged.costId}`} className={smallQuietButton}>
            See cost
            <CaretRight size={16} weight="bold" aria-hidden="true" />
          </Link>
        </div>
      ) : (
        <Link href={`/trips/${tripId}/costs/new?booking=${view.id}`} className={`${smallQuietButton} w-full`}>
          <Receipt size={18} weight="bold" aria-hidden="true" />
          Log this as a paid cost
        </Link>
      )}

      <Link
        href={`/trips/${tripId}/bookings/${view.id}/edit`}
        className={`${smallQuietButton} w-full`}
      >
        <PencilSimple size={18} weight="bold" aria-hidden="true" />
        Edit booking
      </Link>
    </section>
  );
}
