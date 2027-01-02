import Link from "next/link";
import {
  AirplaneTilt,
  Bed,
  CaretRight,
  CheckCircle,
  Coins,
  PencilSimple,
  Receipt,
  Ticket,
} from "@phosphor-icons/react/dist/ssr";
import { CopyButton } from "@/components/copy-button";
import { PlaceLink } from "@/components/place-link";
import { cardClass, smallQuietButton } from "@/components/ui";
import { BookingHeader, flightDays, RoutePanel, StayPanel } from "@/components/booking-panels";
import type { BookingView } from "@/lib/booking-view";
import { bookingTitle } from "@/lib/cost-form-state";
import { formatCost } from "@/lib/idea-options";
import { formatMoney } from "@/lib/money";

// A booking on the Bookings tab. The id lets the schedule link straight to it. With `locked`
// (the trip is over) it can't be edited; the links to its cost stay.
export function BookingCard({
  view,
  tripId,
  locked = false,
}: {
  view: BookingView;
  tripId: string;
  locked?: boolean;
}) {
  const isFlight = view.kind === "flight";
  const title = bookingTitle(view);
  const line = view.kind === "flight" ? flightDays(view) : view.address;
  const link = view.kind === "stay" ? view.link : null;

  return (
    <section id={`booking-${view.id}`} aria-label={title} className={`${cardClass} scroll-mt-4 gap-3`}>
      <BookingHeader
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

      {link ? <PlaceLink href={link} name={title} /> : null}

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

      {locked ? null : (
        <Link
          href={`/trips/${tripId}/bookings/${view.id}/edit`}
          className={`${smallQuietButton} w-full`}
        >
          <PencilSimple size={18} weight="bold" aria-hidden="true" />
          Edit booking
        </Link>
      )}
    </section>
  );
}
