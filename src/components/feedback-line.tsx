import Link from "next/link";
import { focusRing } from "@/components/ui";
import type { FeedbackScreen } from "@/lib/feedback-input";

// The quiet way to feedback at the end of each trip tab.
export function FeedbackLine({ from }: { from: FeedbackScreen }) {
  return (
    <p className="text-center text-[13px] text-muted">
      Something off, or missing?{" "}
      <Link
        href={`/feedback?from=${from}`}
        className={`inline-flex min-h-11 items-center font-bold text-blue-text underline underline-offset-2 ${focusRing}`}
      >
        Send feedback
      </Link>
    </p>
  );
}
