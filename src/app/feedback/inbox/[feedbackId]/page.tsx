import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { FeedbackAnswerForm } from "@/components/feedback-answer-form";
import { FeedbackDate } from "@/components/feedback-date";
import { TaskBand, TaskBandLoading } from "@/components/task-band";
import { cardClass, screenClass } from "@/components/ui";
import { getCurrentUserForPage } from "@/lib/current-user";
import { firstNameOf } from "@/lib/display-name";
import { getInboxItem } from "@/lib/feedback";
import { FEEDBACK_SCREENS, kindLabel } from "@/lib/feedback-input";

type Props = { params: Promise<{ feedbackId: string }> };

async function Message({ params }: Props) {
  const user = await getCurrentUserForPage();
  const { feedbackId } = await params;
  const item = await getInboxItem(user.id, feedbackId);
  if (!item) notFound();
  const name = firstNameOf(item.senderName);
  const screen = FEEDBACK_SCREENS.find((entry) => entry.value === item.screen)?.label;

  return (
    <>
      <TaskBand backHref="/feedback/inbox" backLabel="Feedback inbox" title={`${kindLabel(item.kind)} from ${name}`} />
      <main className={screenClass}>
        <div className={`${cardClass} gap-4 p-5`}>
          <p className="text-[17px] wrap-anywhere whitespace-pre-line">{item.message}</p>
          <p className="text-[13px] wrap-anywhere text-muted">
            {name} · <FeedbackDate at={item.createdAt} time />
            {screen ? (
              <>
                <br />
                Screen: {screen}
              </>
            ) : null}
            {item.device ? (
              <>
                <br />
                Phone: {item.device}
              </>
            ) : null}
          </p>
          {/* Keyed by what is saved, so that a kept page never shows an older answer. */}
          <FeedbackAnswerForm
            key={`${item.id} ${item.status} ${item.reply}`}
            id={item.id}
            status={item.status}
            reply={item.reply ?? ""}
            name={name}
          />
        </div>
      </main>
    </>
  );
}

// Fixed, never a name.
export const metadata: Metadata = { title: "Feedback inbox | Sidequest" };

export default function FeedbackMessagePage({ params }: Props) {
  return (
    <Suspense fallback={<TaskBandLoading />}>
      <Message params={params} />
    </Suspense>
  );
}
