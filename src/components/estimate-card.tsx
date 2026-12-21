import { formatCost } from "@/lib/idea-options";
import type { TripEstimate } from "@/lib/trip-estimate";

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

// The plan's cost per person, at the top of the Bookings tab. It is the plan, not what was
// paid (that is Costs). Hidden when nothing is priced in the trip's currency.
export function EstimateCard({ estimate, currency }: { estimate: TripEstimate; currency: string }) {
  if (estimate.bookingCount + estimate.scheduleCount === 0) return null;
  const parts = [
    estimate.bookingCount > 0
      ? `${formatCost(estimate.fromBookings, currency)} from ${count(estimate.bookingCount, "booking", "bookings")}`
      : null,
    estimate.scheduleCount > 0
      ? `${formatCost(estimate.fromSchedule, currency)} from ${count(estimate.scheduleCount, "schedule item", "schedule items")}`
      : null,
  ].filter(Boolean);
  return (
    <section
      aria-label="Estimated trip cost"
      className="grid min-w-0 gap-1.5 rounded-card bg-blue-soft p-4"
    >
      <h2 className="text-sm font-bold">Estimated trip cost</h2>
      <p className="flex flex-wrap items-baseline gap-x-2">
        <span className="font-display text-[30px] leading-none font-bold tabular-nums">
          ~{formatCost(estimate.total, currency)}
        </span>
        <span className="text-[15px] font-bold">per person</span>
      </p>
      <p className="text-[13px] font-bold text-blue-text wrap-anywhere">{parts.join(" · ")}</p>
      <p className="text-[13px]">This is the plan. Costs shows what was actually paid.</p>
      {estimate.unpriced > 0 ? (
        <p className="text-[13px]">
          {estimate.unpriced === 1
            ? "1 thing on the plan has no price yet."
            : `${estimate.unpriced} things on the plan have no price yet.`}
        </p>
      ) : null}
    </section>
  );
}
