"use client";

import { useEffect, useState } from "react";
import { WifiSlash } from "@phosphor-icons/react/dist/ssr";
import { OfflineTrip, type Tab } from "@/components/offline/offline-trip";
import { OfflineTrips } from "@/components/offline/offline-trips";
import { cardClass, screenClass, skeleton } from "@/components/ui";
import { savedWhen } from "@/lib/offline/saved-time";
import { openStore, type StoredRecord } from "@/lib/offline/store";
import { todayInZone } from "@/lib/trip-dates";

type Screen = { path: string; now: Date; records: StoredRecord[] };

// The saved trips, with the 7-day rule applied first. If the phone's database can't be used,
// nothing is shown from it.
async function readPhone(): Promise<StoredRecord[]> {
  try {
    const store = await openStore();
    try {
      await store.applyAgeRule(Date.now());
      return await store.readTrips();
    } finally {
      store.close();
    }
  } catch {
    return [];
  }
}

// Changes only when there is something new to draw, so a QR picture isn't loaded again. "Today"
// is the trip's own day, which can turn while the phone's has not.
const key = ({ now, records }: Screen) =>
  [
    now.toDateString(),
    ...records.map(
      ({ trip, savedAt, detailsErased }) => `${trip.id} ${savedAt} ${detailsErased} ${todayInZone(trip.timeZone, now)}`,
    ),
  ].join();

function Bar({ record, now }: { record: StoredRecord | undefined; now: Date }) {
  let text = "No internet.";
  if (record) {
    const saved = savedWhen(record.savedAt, now);
    text = `No internet. This is your trip as of ${saved.today ? `today, ${saved.time}` : saved.day}.`;
  }
  return (
    <div className="bg-ink text-[13px] font-bold text-bg md:order-[-3]">
      <p className="mx-auto flex max-w-[480px] items-center gap-2 px-4 py-2.5 md:max-w-[640px]">
        <WifiSlash size={18} weight="bold" aria-hidden="true" className="shrink-0" />
        <span>{text}</span>
      </p>
    </div>
  );
}

export function OfflineScreen() {
  const [screen, setScreen] = useState<Screen | null>(null);

  // The address is the person's own, not /offline, and the copy is on the phone: both are read
  // only after the page has mounted.
  useEffect(() => {
    let closed = false;
    const load = async () => {
      const records = await readPhone();
      if (closed) return;
      const next = { path: window.location.pathname, now: new Date(), records };
      setScreen((current) => (current && key(current) === key(next) ? current : next));
    };
    const whenVisible = () => {
      if (document.visibilityState === "visible") load();
    };
    const reload = () => window.location.reload();
    load();
    const timer = setInterval(load, 60_000);
    document.addEventListener("visibilitychange", whenVisible);
    window.addEventListener("online", reload, { once: true });
    return () => {
      closed = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", whenVisible);
      window.removeEventListener("online", reload);
    };
  }, []);

  if (!screen) {
    return (
      <div aria-hidden="true" className={`${screenClass} flex-1`}>
        {[0, 1].map((n) => (
          <div key={n} className={`${cardClass} gap-3`}>
            <div className={`h-5 w-40 ${skeleton} rounded-full bg-chip`} />
            <div className={`h-4 w-2/3 ${skeleton} rounded-full bg-chip`} />
          </div>
        ))}
      </div>
    );
  }

  const { path, now, records } = screen;
  const [, id, tab] = path.match(/^\/trips\/([^/]+)(?:\/(schedule|bookings|costs|ideas))?\/?$/) ?? [];
  const record = records.find((entry) => entry.trip.id === id);
  // With several trips listed, the bar names the one saved longest ago.
  const oldest = [...records].sort((a, b) => a.savedAt - b.savedAt)[0];

  return (
    <div data-offline-screen={path} className="flex flex-1 flex-col">
      <Bar record={record ?? oldest} now={now} />
      {record ? (
        <OfflineTrip record={record} tab={(tab as Tab) ?? "schedule"} now={now} />
      ) : (
        <OfflineTrips records={records} now={now} />
      )}
    </div>
  );
}
