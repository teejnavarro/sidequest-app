"use client";

import { useActionState } from "react";
import { deleteBookingAction, type DeleteBookingState } from "../../actions";
import { HoldButton } from "@/components/hold-button";
import { errorClass } from "@/components/ui";

const initialState: DeleteBookingState = {};

export function DeleteBookingForm({ tripId, bookingId }: { tripId: string; bookingId: string }) {
  const [state, formAction, pending] = useActionState(deleteBookingAction, initialState);

  return (
    <form action={formAction} className="grid gap-3">
      <input type="hidden" name="tripId" value={tripId} />
      <input type="hidden" name="bookingId" value={bookingId} />
      <HoldButton label="Delete booking" pendingLabel="Deleting…" pending={pending} />
      <p role="alert" className={`${errorClass} empty:hidden`}>
        {state.error}
      </p>
    </form>
  );
}
