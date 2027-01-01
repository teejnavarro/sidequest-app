"use client";

import { useEffect } from "react";
import { offlineSync } from "@/lib/offline/sync";

// On a trip's tabs: in the installed app, keeps a copy of the trip on the phone.
export function SaveThisTrip({ tripId }: { tripId: string }) {
  useEffect(() => {
    offlineSync.sync({ openTrip: tripId });
  }, [tripId]);
  return null;
}
