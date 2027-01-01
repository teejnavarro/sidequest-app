"use client";

import { useEffect, useState } from "react";
import { CheckCircle } from "@phosphor-icons/react/dist/ssr";
import { installed } from "@/lib/offline/installed";
import { savedWhen } from "@/lib/offline/saved-time";
import { openStore } from "@/lib/offline/store";
import { offlineSync } from "@/lib/offline/sync";

// Says the trip is on the phone, in the installed app, only once the copy has been read back
// and only when it was saved today.
export function SavedNote({ tripId }: { tripId: string }) {
  const [time, setTime] = useState<string | null>(null);

  useEffect(() => {
    if (!installed()) return;
    let closed = false;
    const read = async () => {
      try {
        const store = await openStore();
        try {
          const record = await store.readTrip(tripId);
          const saved = record && savedWhen(record.savedAt, new Date());
          if (!closed) setTime(saved?.today ? saved.time : null);
        } finally {
          store.close();
        }
      } catch {
        // No database: no note.
      }
    };
    read();
    const stop = offlineSync.onSaved(read);
    return () => {
      closed = true;
      stop();
    };
  }, [tripId]);

  if (!time) return null;
  return (
    <p className="flex items-start gap-2.5 rounded-field bg-blue-soft px-3 py-2.5 text-[13px]">
      <CheckCircle size={18} weight="bold" aria-hidden="true" className="mt-px shrink-0 text-blue-text" />
      <span>
        <b>Saved on this phone, today at {time}.</b> You can see the schedule, bookings and payment details even
        without internet.
      </span>
    </p>
  );
}
