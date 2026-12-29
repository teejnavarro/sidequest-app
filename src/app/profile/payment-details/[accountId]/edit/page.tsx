import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getCurrentUserForPage } from "@/lib/current-user";
import { InfoNote } from "@/components/info-note";
import { PaymentAccountForm } from "@/components/payment-account-form";
import { TaskBand, TaskBandLoading } from "@/components/task-band";
import { TryAgainButton } from "@/components/try-again-button";
import { cardClass, dangerButton, linkClass, screenClass, skeleton } from "@/components/ui";
import { accountLabel } from "@/lib/payment-input";
import { getMyPaymentAccount } from "@/lib/payments";

// Only the person who saved these details gets here: anyone else sees the same "not found" as
// for details that do not exist. The title depends on the account, so the header waits with it.
async function EditPaymentDetailsContent({ params }: { params: Promise<{ accountId: string }> }) {
  const { accountId } = await params;
  const user = await getCurrentUserForPage();
  const account = await getMyPaymentAccount(user.id, accountId);
  if (!account) notFound();
  const deleteHref = `/profile/payment-details/${account.id}/delete`;

  return (
    <>
      <TaskBand
        backHref="/profile"
        backLabel="Profile"
        title={account.unreadable ? accountLabel(account) : "Edit payment details"}
      />
      <main className={screenClass}>
        {account.unreadable ? (
          <div className={`${cardClass} gap-4 px-5 py-5`}>
            <InfoNote>
              We can&apos;t show these details right now. Try again later. If they still don&apos;t show, delete them
              and add them again.
            </InfoNote>
            <TryAgainButton />
            <Link href={deleteHref} className={`${dangerButton} w-full`}>
              Delete these details
            </Link>
          </div>
        ) : (
          <>
            <div className={`${cardClass} gap-4`}>
              <PaymentAccountForm
                accountId={account.id}
                values={{
                  kind: account.kind,
                  bankName: account.bankName ?? "",
                  accountName: account.accountName,
                  number: account.number,
                }}
                savedQrSrc={account.hasQr ? `/profile/payment-details/${account.id}/qr` : null}
              />
            </div>
            <Link href={deleteHref} className={`${linkClass} justify-self-start text-owe`}>
              Delete these details
            </Link>
          </>
        )}
      </main>
    </>
  );
}

export const metadata: Metadata = { title: "Edit payment details | Sidequest" };

export default function EditPaymentDetailsPage({
  params,
}: PageProps<"/profile/payment-details/[accountId]/edit">) {
  return (
    <Suspense
      fallback={
        <>
          <TaskBandLoading />
          <div className={screenClass} aria-hidden="true">
            <div className={`h-96 ${skeleton} rounded-card bg-chip`} />
          </div>
        </>
      }
    >
      <EditPaymentDetailsContent params={params} />
    </Suspense>
  );
}
