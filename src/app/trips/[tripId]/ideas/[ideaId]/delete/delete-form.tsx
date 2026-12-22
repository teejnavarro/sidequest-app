"use client";

import { useActionState } from "react";
import { deleteIdeaAction, type DeleteIdeaState } from "../../actions";
import { HoldButton } from "@/components/hold-button";
import { errorClass } from "@/components/ui";

const initialState: DeleteIdeaState = {};

export function DeleteIdeaForm({ tripId, ideaId }: { tripId: string; ideaId: string }) {
  const [state, formAction, pending] = useActionState(deleteIdeaAction, initialState);

  return (
    <form action={formAction} className="grid gap-3">
      <input type="hidden" name="tripId" value={tripId} />
      <input type="hidden" name="ideaId" value={ideaId} />
      <HoldButton label="Delete idea" pendingLabel="Deleting…" pending={pending} />
      <p role="alert" className={`${errorClass} empty:hidden`}>
        {state.error}
      </p>
    </form>
  );
}
