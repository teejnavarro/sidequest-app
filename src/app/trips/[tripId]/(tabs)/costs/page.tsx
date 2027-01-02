import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CaretRight, DownloadSimple, PencilSimple, Plus, Trash } from "@phosphor-icons/react/dist/ssr";
import { getCurrentUserForPage } from "@/lib/current-user";
import { getTripForMember } from "@/lib/trips";
import { getBalancesForMember, listCostsForMember, type CostListItem } from "@/lib/costs";
import { formatMoney } from "@/lib/money";
import { dayLabel } from "@/lib/schedule-options";
import { BalanceLine } from "@/components/balance-line";
import { CostCategoryIcon } from "@/components/cost-category";
import { SwipeRow } from "@/components/swipe-row";
import { FeedbackLine } from "@/components/feedback-line";
import { cardClass, focusRing, linkClass, primaryButton, screenClass, skeleton } from "@/components/ui";

export const metadata: Metadata = { title: "Costs | Sidequest" };

const count = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

// One row: what, how much, who paid, the viewer's share, and who added or edited it. The
// whole row opens the cost's breakdown page. Swiping it left shows Edit and Delete, the same two
// links that page has; Delete still asks first.
function CostRow({ cost, tripId }: { cost: CostListItem; tripId: string }) {
  const url = `/trips/${tripId}/costs/${cost.id}`;
  const action = `grid content-center justify-items-center gap-0.5 rounded-field text-xs font-bold ${focusRing} focus-visible:outline-offset-[-3px]!`;
  const shortcuts = (
    <>
      <Link href={`${url}/edit`} prefetch={false} aria-label={`Edit ${cost.description}`} className={`${action} bg-blue-soft text-blue-text`}>
        <PencilSimple size={20} weight="bold" aria-hidden="true" />
        Edit
      </Link>
      <Link href={`${url}/delete`} prefetch={false} aria-label={`Delete ${cost.description}`} className={`${action} bg-owe text-card`}>
        <Trash size={20} weight="bold" aria-hidden="true" />
        Delete
      </Link>
    </>
  );

  return (
    <li className="border-t border-line first:border-t-0">
      <SwipeRow actions={shortcuts} actionCount={2}>
        <Link
          href={url}
          className={`grid min-h-11 grid-cols-[2.5rem_minmax(0,1fr)_auto] items-start gap-x-3 gap-y-0.5 py-3 ${focusRing} focus-visible:outline-offset-[-2px]!`}
        >
          <span className="row-span-3 grid size-10 place-items-center rounded-full bg-blue-soft text-blue-text">
            <CostCategoryIcon category={cost.category} />
          </span>
          <span className="text-[15px] font-bold wrap-anywhere">{cost.description}</span>
          <span className="grid justify-items-end tabular-nums">
            <span className="text-[15px] font-bold">{formatMoney(cost.amount, cost.currency)}</span>
            {cost.original ? (
              <span className="text-xs text-muted">{formatMoney(cost.original.amount, cost.original.currency)}</span>
            ) : null}
          </span>
          <span className="col-span-2 text-[13px] text-muted wrap-anywhere">
            {cost.payer.isYou ? "You" : cost.payer.name}
            {cost.payer.hasLeft ? <span className="text-muted"> (left the trip)</span> : null} paid · split {count(cost.shareCount, "way")} ·{" "}
            {cost.myShare === null ? (
              "you're not in this one"
            ) : (
              <span className="font-bold text-blue-text tabular-nums">
                your share {formatMoney(cost.myShare, cost.currency)}
              </span>
            )}
          </span>
          <span className="col-span-2 text-xs text-muted wrap-anywhere">
            Added by {cost.addedBy}
            {cost.editedBy ? ` · edited by ${cost.editedBy}` : ""}
          </span>
        </Link>
      </SwipeRow>
    </li>
  );
}

// The quiet links under the list. The download is a plain link, so it isn't prefetched. The
// trash link only shows when something is in the trash.
function CostLinks({ tripId, trashCount, download }: { tripId: string; trashCount: number; download: boolean }) {
  if (trashCount === 0 && !download) return null;
  return (
    <div className="flex flex-wrap gap-x-[18px] gap-y-1">
      {trashCount > 0 ? (
        <Link href={`/trips/${tripId}/costs/trash`} className={linkClass}>
          <Trash size={18} aria-hidden="true" />
          Trash ({trashCount})
        </Link>
      ) : null}
      {download ? (
        <a href={`/trips/${tripId}/costs/export`} download className={linkClass}>
          <DownloadSimple size={18} aria-hidden="true" />
          Download costs (CSV)
        </a>
      ) : null}
    </div>
  );
}

// Costs come newest day first, so the same days sit next to each other.
function groupByDay(costs: CostListItem[]): { day: string; costs: CostListItem[] }[] {
  const groups: { day: string; costs: CostListItem[] }[] = [];
  for (const cost of costs) {
    const last = groups[groups.length - 1];
    if (last && last.day === cost.spentOn) last.costs.push(cost);
    else groups.push({ day: cost.spentOn, costs: [cost] });
  }
  return groups;
}

// This page sits inside the trip layout, but that check does not protect it: it checks that
// the person is in the trip for itself.
async function CostsContent({ params }: { params: Promise<{ tripId: string }> }) {
  const { tripId } = await params;
  const user = await getCurrentUserForPage();
  const trip = await getTripForMember(tripId, user.id);
  if (!trip) notFound();

  const [{ costs, trashCount }, balances] = await Promise.all([
    listCostsForMember(tripId, user.id),
    getBalancesForMember(tripId, user.id),
  ]);
  const myNet = balances.people.find((person) => person.isYou)?.net ?? 0;

  const logButton = (
    <Link href={`/trips/${tripId}/costs/new`} className={`${primaryButton} w-full`}>
      <Plus size={20} weight="bold" aria-hidden="true" />
      Log a cost
    </Link>
  );

  if (costs.length === 0) {
    return (
      <main className={`${screenClass} flex-1`}>
        <section className={`${cardClass} gap-3 px-5 py-6`}>
          <p className="font-display text-[19px] font-bold">No costs yet.</p>
          <p>Log the first one: who paid, and who shares it.</p>
          {logButton}
        </section>
        <CostLinks tripId={tripId} trashCount={trashCount} download={false} />
        <FeedbackLine from="costs" />
      </main>
    );
  }

  return (
    <main className={`${screenClass} flex-1`}>
      <section aria-label="Your balance" className={`${cardClass} gap-1 px-5 py-4`}>
        <p className="text-[13px] font-bold text-muted">Your balance for this trip</p>
        <BalanceLine net={myNet} currency={trip.currency} className="font-display text-[30px] leading-none" />
        <p className="text-[13px] text-muted">
          {formatMoney(balances.total, trip.currency)} logged in {count(balances.costCount, "cost")}
        </p>
        <Link
          href={`/trips/${tripId}/costs/balances`}
          className={`mt-2 flex min-h-11 items-center justify-between gap-2 rounded-full bg-chip px-4 text-sm font-bold ${focusRing}`}
        >
          See who owes whom
          <CaretRight size={16} weight="bold" aria-hidden="true" />
        </Link>
      </section>

      {logButton}

      <section aria-label="Costs" className={`${cardClass} gap-0 py-1`}>
        {groupByDay(costs).map((group) => (
          <div key={group.day}>
            <h2 className="pt-3 text-[13px] font-bold text-muted">{dayLabel(group.day)}</h2>
            <ul>
              {group.costs.map((cost) => (
                <CostRow key={cost.id} cost={cost} tripId={tripId} />
              ))}
            </ul>
          </div>
        ))}
      </section>

      <CostLinks tripId={tripId} trashCount={trashCount} download />
      <FeedbackLine from="costs" />
    </main>
  );
}

function CostsLoading() {
  return (
    <div className={`${screenClass} flex-1`} aria-hidden="true">
      <div className={`h-28 ${skeleton} rounded-card bg-chip`} />
      <div className={`h-12 ${skeleton} rounded-full bg-chip`} />
      <div className={`${cardClass} gap-4`}>
        {[0, 1, 2].map((n) => (
          <div key={n} className="flex gap-3">
            <div className={`size-10 ${skeleton} rounded-full bg-chip`} />
            <div className="grid flex-1 gap-2">
              <div className={`h-4 w-2/3 ${skeleton} rounded-full bg-chip`} />
              <div className={`h-3 w-3/4 ${skeleton} rounded-full bg-chip`} />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function CostsPage({ params }: PageProps<"/trips/[tripId]/costs">) {
  return (
    <Suspense fallback={<CostsLoading />}>
      <CostsContent params={params} />
    </Suspense>
  );
}
