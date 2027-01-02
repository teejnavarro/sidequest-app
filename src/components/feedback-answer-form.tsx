"use client";

import { unstable_rethrow } from "next/navigation";
import { useActionState } from "react";
import { answerFeedbackAction } from "@/app/feedback/inbox/actions";
import { ChoiceChips, Field, describedBy } from "@/components/form-fields";
import { errorClass, inputClass, primaryButton } from "@/components/ui";
import { SAVE_FAILED, type FeedbackAnswerState } from "@/lib/feedback-form-state";
import { FEEDBACK_STATUSES } from "@/lib/feedback-input";

// The owner's answer to one message. A lost connection keeps what was typed.
async function save(prev: FeedbackAnswerState, formData: FormData): Promise<FeedbackAnswerState> {
  try {
    return await answerFeedbackAction(prev, formData);
  } catch (error) {
    unstable_rethrow(error); // going back to the inbox, "not found", or signed out
    const values = { status: String(formData.get("status") ?? ""), reply: String(formData.get("reply") ?? "") };
    return { error: SAVE_FAILED, values };
  }
}

export function FeedbackAnswerForm({
  id,
  status,
  reply,
  name,
}: {
  id: string;
  status: string;
  reply: string;
  name: string;
}) {
  const [state, formAction, pending] = useActionState(save, { values: { status, reply } });
  const help = `Only ${name} sees this.`;

  return (
    <form action={formAction} noValidate className="grid gap-4">
      <input type="hidden" name="id" value={id} />
      <ChoiceChips name="status" legend="Mark it as" options={[...FEEDBACK_STATUSES]} value={state.values.status} />
      <Field id="reply" label="Reply (optional)" help={help}>
        <textarea
          id="reply"
          name="reply"
          maxLength={500}
          defaultValue={state.values.reply}
          placeholder="One or two sentences"
          aria-describedby={describedBy("reply", undefined, help)}
          className={`${inputClass} min-h-28 resize-y py-3 placeholder:text-muted`}
        />
      </Field>
      <p role="alert" className={`${errorClass} empty:hidden`}>
        {state.error}
      </p>
      <button type="submit" disabled={pending} className={`${primaryButton} w-full`}>
        Save
      </button>
    </form>
  );
}
