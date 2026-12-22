"use client";

import { useActionState } from "react";
import { deleteTripAction, type DeleteTripState } from "@/app/trips/actions";
import { HoldButton } from "@/components/hold-button";
import { errorClass } from "@/components/ui";

const initialState: DeleteTripState = {};

export function DeleteForm({ tripId }: { tripId: string }) {
  const [state, formAction, pending] = useActionState(deleteTripAction, initialState);

  return (
    <form action={formAction} className="grid gap-3">
      <input type="hidden" name="tripId" value={tripId} />
      <HoldButton label="Delete trip" pendingLabel="Deleting…" pending={pending} />
      <p role="alert" className={`${errorClass} empty:hidden`}>
        {state.error}
      </p>
    </form>
  );
}
