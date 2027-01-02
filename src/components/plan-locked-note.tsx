import { LockSimple } from "@phosphor-icons/react/dist/ssr";
import { InfoNote } from "@/components/info-note";
import { PLAN_LOCKED } from "@/lib/trip-dates";

// First on the Schedule, Ideas and Bookings tabs of a trip that is over.
export function PlanLockedNote() {
  return <InfoNote icon={LockSimple}>{`${PLAN_LOCKED} You can still add and edit costs.`}</InfoNote>;
}
