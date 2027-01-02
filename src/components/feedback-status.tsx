import { Check } from "@phosphor-icons/react/dist/ssr";
import { guestTag, softTag } from "@/components/ui";
import { FEEDBACK_STATUSES, type FeedbackStatus } from "@/lib/feedback-input";

// The tag for where a message stands, on the sender's list and in the inbox.
export function FeedbackStatusTag({ status }: { status: FeedbackStatus }) {
  const label = FEEDBACK_STATUSES.find((item) => item.value === status)!.label;
  return (
    <span className={status === "planned" || status === "fixed" ? softTag : guestTag}>
      {status === "fixed" ? <Check size={12} weight="bold" aria-hidden="true" className="mr-1" /> : null}
      {label}
    </span>
  );
}
