import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { Plus } from "@phosphor-icons/react/dist/ssr";
import { getCurrentUserForPage } from "@/lib/current-user";
import { INSTALL_CARD_COOKIE } from "@/lib/install";
import { isOwner } from "@/lib/owner";
import { listMyTrips } from "@/lib/trips";
import { AccountMenu } from "@/components/account-menu";
import { Band } from "@/components/band";
import { Face } from "@/components/face";
import { InstallCard } from "@/components/install-card";
import { TripCard } from "@/components/trip-card";
import {
  cardClass,
  primaryButton,
  screenBase,
  skeleton,
} from "@/components/ui";

async function TripsContent() {
  const user = await getCurrentUserForPage();
  const trips = await listMyTrips(user.id);
  const now = new Date(); // after the session was read, so it is request-time
  const askToGetApp = !(await cookies()).has(INSTALL_CARD_COOKIE);

  return (
    <>
      <Band lift>
        <div className="flex items-center justify-between gap-3">
          <h1 className="text-[30px]">My trips</h1>
          <AccountMenu owner={isOwner(user.id)}>
            <Face userId={user.id} name={user.name} image={user.image} size={44} />
          </AccountMenu>
        </div>
      </Band>
      <main className={`${screenBase} -mt-5`}>
        {trips.length === 0 ? (
          <div className={`${cardClass} gap-3 px-5 py-6`}>
            <h2 className="text-[19px]">Start your first trip</h2>
            <p className="text-[13px] text-muted">
              Add the dates, then send your group the invite link.
            </p>
            <Link href="/trips/new" className={`${primaryButton} w-full`}>
              <Plus size={20} weight="bold" aria-hidden="true" />
              New trip
            </Link>
          </div>
        ) : (
          <>
            {askToGetApp ? <InstallCard /> : null}
            {trips.map((trip) => (
              <TripCard key={trip.id} trip={trip} now={now} />
            ))}
            <Link href="/trips/new" className={`${primaryButton} w-full`}>
              <Plus size={20} weight="bold" aria-hidden="true" />
              New trip
            </Link>
          </>
        )}
      </main>
    </>
  );
}

function TripsLoading() {
  return (
    <div aria-hidden="true">
      <div className="bg-band">
        <div className="mx-auto max-w-[480px] px-4 pt-5 pb-9 md:max-w-[640px]">
          <div className={`h-9 w-32 ${skeleton} rounded-full bg-on-band/20`} />
        </div>
      </div>
      <div className={`${screenBase} -mt-5`}>
        {[0, 1].map((n) => (
          <div key={n} className={`${cardClass} gap-3`}>
            <div className={`h-6 w-2/3 ${skeleton} rounded-full bg-chip`} />
            <div className={`h-4 w-full ${skeleton} rounded-full bg-chip`} />
            <div className={`h-8 w-40 ${skeleton} rounded-full bg-chip`} />
          </div>
        ))}
      </div>
    </div>
  );
}

export const metadata: Metadata = { title: "My trips | Sidequest" };

export default function TripsPage() {
  return (
    <Suspense fallback={<TripsLoading />}>
      <TripsContent />
    </Suspense>
  );
}
