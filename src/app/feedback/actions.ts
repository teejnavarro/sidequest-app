"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { getCurrentUser } from "@/lib/current-user";
import { deviceLabel } from "@/lib/device-label";
import { sendFeedback } from "@/lib/feedback";
import { SEND_FAILED, type FeedbackFormState } from "@/lib/feedback-form-state";
import { readScreen, validateFeedback } from "@/lib/feedback-input";
import { notifyLater } from "@/lib/notify-later";

const LIMIT =
  "You've sent 10 messages in the last 24 hours, which is the most we can take. Please send this one tomorrow.";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Only these four fields are read. The device comes from the request, never from the form.
export async function sendFeedbackAction(_prev: FeedbackFormState, formData: FormData): Promise<FeedbackFormState> {
  const user = await getCurrentUser(); // outside any try, so its redirect gets out
  const text = (name: string) => {
    const value = formData.get(name);
    return typeof value === "string" ? value : "";
  };
  const values = { kind: text("kind"), message: text("message") };
  const refused = (errors: FeedbackFormState["errors"]): FeedbackFormState => ({ errors, values, outcome: "editing" });

  const checked = validateFeedback(values);
  if (!checked.ok) return refused(checked.errors);
  const id = text("id");
  if (!UUID.test(id)) return refused({ form: SEND_FAILED });
  const device = deviceLabel((await headers()).get("user-agent"));

  let result: Awaited<ReturnType<typeof sendFeedback>>;
  try {
    result = await sendFeedback(user.id, id, { ...checked.value, screen: readScreen(formData.get("screen")), device });
  } catch {
    return refused({ form: SEND_FAILED }); // not logged: a database error can quote the message
  }
  if (result === "limit") return refused({ form: LIMIT });
  if (result === "ok") notifyLater({ kind: "feedback", actorId: user.id, feedbackId: id });
  revalidatePath("/feedback");
  revalidatePath("/feedback/inbox");
  return { errors: {}, values: { kind: "", message: "" }, outcome: "sent" };
}
