import { after } from "next/server";

// The one way to tell people about a saved change. The sending starts once the answer has gone
// out. It returns nothing and never throws, so it can't make a saved change look failed.

export type TripEvent = { tripId: string; actorId: string } & (
  | { kind: "costs"; costId: string }
  | { kind: "payments"; paymentId: string }
  | { kind: "bookings"; bookingId: string }
  | { kind: "ideas" | "approvals"; ideaId: string }
  | { kind: "schedule" | "people" }
);
// A message to the owner, or the owner's reply to one. Neither belongs to a trip.
export type FeedbackEvent = { kind: "replies" | "feedback"; actorId: string; feedbackId: string };
export type NotifyEvent = TripEvent | FeedbackEvent;

const failed = () => console.error("notify-failed");

export function notifyLater(event: NotifyEvent): void {
  try {
    after(async () => {
      try {
        // Loaded here, so an action doesn't carry the database and the push library with it.
        const { sendNotifications } = await import("@/lib/notify");
        await sendNotifications(event);
      } catch {
        failed();
      }
    });
  } catch {
    failed();
  }
}
