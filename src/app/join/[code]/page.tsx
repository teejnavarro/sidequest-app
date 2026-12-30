import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getOptionalUserForPage } from "@/lib/current-user";
import { isInviteCode } from "@/lib/invite-code";
import {
  getTripByInviteCode,
  hasLeftSpot,
  isTripMember,
  listUnclaimedGuestsByInviteCode,
} from "@/lib/trips";
import { screenClass, skeleton } from "@/components/ui";
import { AppIcon } from "@/components/app-icon";
import { JoinView } from "./join-view";

// Fixed text only: chat apps build link previews from this, and nothing about the trip
// (not even its name) may appear there.
export const metadata: Metadata = {
  title: "You're invited | Sidequest",
  robots: { index: false, follow: false },
};

async function JoinContent({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  if (!isInviteCode(code)) notFound();
  const invited = await getTripByInviteCode(code);
  if (!invited) notFound();

  const user = await getOptionalUserForPage();
  const lowerCode = code.toLowerCase();

  if (!user) return <JoinView invited={invited} code={lowerCode} signedIn={false} />;

  if (await isTripMember(invited.id, user.id)) redirect(`/trips/${invited.id}/schedule`);
  // Guest names are read only here, for a signed-in person who is not in the trip yet. Someone
  // who left already has a spot, so they get no guest question: Join trip switches it back on.
  const guests = (await hasLeftSpot(invited.id, user.id))
    ? []
    : await listUnclaimedGuestsByInviteCode(lowerCode);
  return <JoinView invited={invited} code={lowerCode} signedIn guests={guests} />;
}

function JoinLoading() {
  return (
    <div aria-hidden="true" className="grid gap-4 rounded-card border border-line bg-card px-5 py-6">
      <div className={`h-9 w-3/4 ${skeleton} rounded-full bg-chip`} />
      <div className={`h-4 w-1/2 ${skeleton} rounded-full bg-chip`} />
      <div className={`h-12 w-full ${skeleton} rounded-full bg-chip`} />
    </div>
  );
}

export default function JoinPage({ params }: PageProps<"/join/[code]">) {
  return (
    <main className={screenClass}>
      <p className="flex items-center gap-2.5 font-display text-[19px] font-bold">
        <AppIcon variant="tile" />
        Sidequest
      </p>
      <Suspense fallback={<JoinLoading />}>
        <JoinContent params={params} />
      </Suspense>
    </main>
  );
}
