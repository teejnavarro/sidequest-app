"use server";

import { revalidatePath } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/current-user";
import { answerFeedback } from "@/lib/feedback";
import { SAVE_FAILED, type FeedbackAnswerState } from "@/lib/feedback-form-state";
import { validateAnswer } from "@/lib/feedback-input";
import { notifyLater } from "@/lib/notify-later";

// Who may answer is decided in feedback.ts: anyone else gets "not found".
export async function answerFeedbackAction(
  _prev: FeedbackAnswerState,
  formData: FormData,
): Promise<FeedbackAnswerState> {
  const user = await getCurrentUser(); // outside any try, so its redirect gets out
  const text = (name: string) => {
    const value = formData.get(name);
    return typeof value === "string" ? value : "";
  };
  const values = { status: text("status"), reply: text("reply") };
  const failed: FeedbackAnswerState = { error: SAVE_FAILED, values };
  const answer = validateAnswer(values);
  if (!answer) return failed;
  const id = text("id");

  let saved: Awaited<ReturnType<typeof answerFeedback>>;
  try {
    saved = await answerFeedback(user.id, id, answer);
  } catch {
    return failed; // not logged: a database error can quote the reply
  }
  if (!saved) notFound();
  if (saved.replied) notifyLater({ kind: "replies", actorId: user.id, feedbackId: id });
  revalidatePath("/feedback");
  revalidatePath("/feedback/inbox");
  redirect("/feedback/inbox");
}
