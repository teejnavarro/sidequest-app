// What the Send feedback form knows between tries. A refused send always brings `values` back,
// because React empties a form when its action ends and puts the defaults back.
export type FeedbackFormState = {
  errors: { kind?: string; message?: string; form?: string };
  values: { kind: string; message: string };
  outcome: "editing" | "sent" | "offline";
};

// The same for the owner's form on one message.
export type FeedbackAnswerState = { error?: string; values: { status: string; reply: string } };
export const SAVE_FAILED = "Couldn't save these details. Please try again.";

// Used by the action and by the form, when the answer never arrives.
export const SEND_FAILED = "Couldn't send your feedback. Please try again.";
