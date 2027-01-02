import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Tray } from "@phosphor-icons/react/dist/ssr";
import { Face } from "@/components/face";
import { FeedbackDate } from "@/components/feedback-date";
import { FeedbackStatusTag } from "@/components/feedback-status";
import { TaskBand, TaskBandLoading } from "@/components/task-band";
import { cardClass, chipClass, chipSelectedClass, pressCard, screenClass } from "@/components/ui";
import { getCurrentUserForPage } from "@/lib/current-user";
import { firstNameOf } from "@/lib/display-name";
import { listInbox } from "@/lib/feedback";
import { FEEDBACK_STATUSES, kindLabel } from "@/lib/feedback-input";

type Props = { searchParams: Promise<{ status?: string | string[] }> };

// The band waits too, so that a stranger never sees the title.
async function Inbox({ searchParams }: Props) {
  const user = await getCurrentUserForPage();
  const { status } = await searchParams;
  let shown = FEEDBACK_STATUSES.find((item) => item.value === status)?.value ?? "new";
  let inbox = await listInbox(user.id, shown);
  // A status with nothing in it can't be opened, New apart.
  if (inbox && shown !== "new" && inbox.counts[shown] === 0) {
    shown = "new";
    inbox = await listInbox(user.id, shown);
  }
  if (!inbox) notFound();
  const { counts, items } = inbox;

  return (
    <>
      <TaskBand backHref="/trips" backLabel="My trips" title="Feedback inbox" />
      <main className={screenClass}>
        <nav aria-label="Status" className="flex flex-wrap gap-2">
          {FEEDBACK_STATUSES.map(({ value, label }) => {
            const chip = (
              <>
                {label} <span className="font-medium tabular-nums">{counts[value]}</span>
              </>
            );
            return value !== "new" && counts[value] === 0 ? (
              <span key={value} className={chipClass}>
                {chip}
              </span>
            ) : (
              <Link
                key={value}
                href={value === "new" ? "/feedback/inbox" : `/feedback/inbox?status=${value}`}
                aria-current={value === shown ? "page" : undefined}
                className={value === shown ? chipSelectedClass : chipClass}
              >
                {chip}
              </Link>
            );
          })}
        </nav>
        {items.length === 0 ? (
          <div className={`${cardClass} gap-3 px-5 py-6`}>
            <span className="grid size-10 place-items-center rounded-full bg-blue-soft text-blue-text">
              <Tray size={22} weight="bold" aria-hidden="true" />
            </span>
            <h2 className="text-[19px]">Nothing new</h2>
            <p>New messages land here.</p>
          </div>
        ) : (
          <section className={`${cardClass} px-5 py-1`}>
            <ul className="divide-y divide-line">
              {items.map((item) => (
                <li key={item.id} className="min-w-0">
                  <Link href={`/feedback/inbox/${item.id}`} className={`grid min-w-0 gap-1.5 py-3.5 ${pressCard}`}>
                    <span className="flex items-center justify-between gap-3">
                      <span className="flex min-w-0 items-center gap-2">
                        <Face userId={item.senderId} name={item.senderName} image={item.senderImage} size={28} decorative />
                        <b className="min-w-0 truncate">{firstNameOf(item.senderName)}</b>
                        <span className="text-[13px] whitespace-nowrap text-muted">
                          {kindLabel(item.kind)} · <FeedbackDate at={item.createdAt} />
                        </span>
                      </span>
                      <FeedbackStatusTag status={item.status} />
                    </span>
                    <span className="line-clamp-3 wrap-anywhere whitespace-pre-line">{item.message}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>
    </>
  );
}

// Fixed, never a name.
export const metadata: Metadata = { title: "Feedback inbox | Sidequest" };

export default function FeedbackInboxPage({ searchParams }: Props) {
  return (
    <Suspense fallback={<TaskBandLoading />}>
      <Inbox searchParams={searchParams} />
    </Suspense>
  );
}
