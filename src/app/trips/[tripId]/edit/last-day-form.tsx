"use client";

import { useActionState } from "react";
import { extendTripAction } from "@/app/trips/actions";
import { Field, describedBy } from "@/components/form-fields";
import { cardClass, errorClass, helpClass, inputClass, primaryButton } from "@/components/ui";

// The one thing still editable on a trip that is over, for its owner: a later last day.
export function LastDayForm({ tripId, endDate }: { tripId: string; endDate: string }) {
  const [state, formAction, pending] = useActionState(extendTripAction, { value: endDate });

  return (
    <form action={formAction} className={`${cardClass} gap-4 p-5`} noValidate>
      <input type="hidden" name="tripId" value={tripId} />
      <div className="grid gap-1">
        <h2 className="text-[19px]">Was the trip longer?</h2>
        <p className={helpClass}>
          Move the last day to today or later, and everyone can change the plan again until that day ends.
        </p>
      </div>
      <Field id="endDate" label="Back" error={state.error}>
        <input
          id="endDate"
          name="endDate"
          type="date"
          defaultValue={state.value}
          aria-invalid={state.error ? true : undefined}
          aria-describedby={describedBy("endDate", state.error)}
          className={`${inputClass} min-w-0`}
        />
      </Field>
      <p role="alert" className={`${errorClass} empty:hidden`}>
        {state.formError}
      </p>
      <button type="submit" disabled={pending} className={`${primaryButton} w-full`}>
        {pending ? "Saving…" : "Save last day"}
      </button>
    </form>
  );
}
