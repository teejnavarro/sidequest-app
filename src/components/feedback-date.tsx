"use client";

import { useSyncExternalStore } from "react";
import { feedbackDay, feedbackTime } from "@/lib/feedback-when";

const never = () => () => {};

// "Today" or "Mar 3" by the viewer's clock, which the server doesn't know: nothing there.
export function FeedbackDate({ at, time }: { at: Date; time?: boolean }) {
  return useSyncExternalStore(
    never,
    () => (time ? `${feedbackDay(at, new Date())}, ${feedbackTime(at)}` : feedbackDay(at, new Date())),
    () => "",
  );
}
