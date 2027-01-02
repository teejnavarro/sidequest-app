import { Suspense } from "react";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { ArrowBendDownRight } from "@phosphor-icons/react/dist/ssr";
import { FeedbackDate } from "@/components/feedback-date";
import { FeedbackForm } from "@/components/feedback-form";
import { FeedbackStatusTag } from "@/components/feedback-status";
import { TaskBand } from "@/components/task-band";
import { cardClass, screenClass, skeleton } from "@/components/ui";
import { getCurrentUserForPage } from "@/lib/current-user";
import { deviceLabel } from "@/lib/device-label";
import { listMyFeedback } from "@/lib/feedback";
import { FEEDBACK_KINDS, readScreen } from "@/lib/feedback-input";

type Props = { searchParams: Promise<{ from?: string | string[] }> };

async function FeedbackContent({ searchParams }: Props) {
  const user = await getCurrentUserForPage();
  const [{ from }, requestHeaders, sent] = await Promise.all([searchParams, headers(), listMyFeedback(user.id)]);

  return (
    <>
      <FeedbackForm key={user.id} screen={readScreen(from)} device={deviceLabel(requestHeaders.get("user-agent"))} />
      {sent.length > 0 ? (
        <section className={`${cardClass} px-5 py-4`}>
          <h2 className="text-[19px]">What you&apos;ve sent</h2>
          <ul className="divide-y divide-line">
            {sent.map((item) => (
              <li key={item.id} className="grid min-w-0 gap-1.5 py-3.5">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-[13px] text-muted">
                    {FEEDBACK_KINDS.find((entry) => entry.value === item.kind)!.label} ·{" "}
                    <FeedbackDate at={item.createdAt} />
                  </span>
                  <FeedbackStatusTag status={item.status} />
                </div>
                <p className="wrap-anywhere whitespace-pre-line">{item.message}</p>
                {item.reply ? (
                  <div className="flex items-start gap-2.5 rounded-field bg-blue-soft px-3 py-2.5 text-[13px]">
                    <ArrowBendDownRight size={18} weight="bold" aria-hidden="true" className="shrink-0 text-blue-text" />
                    <p className="min-w-0 wrap-anywhere whitespace-pre-line">
                      <b>Reply:</b> {item.reply}
                    </p>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}

export const metadata: Metadata = { title: "Send feedback | Sidequest" };

export default function FeedbackPage({ searchParams }: Props) {
  return (
    <>
      <TaskBand backHref="/trips" backLabel="My trips" title="Send feedback" />
      <main className={screenClass}>
        <Suspense fallback={<div aria-hidden="true" className={`h-96 rounded-card bg-chip ${skeleton}`} />}>
          <FeedbackContent searchParams={searchParams} />
        </Suspense>
      </main>
    </>
  );
}
