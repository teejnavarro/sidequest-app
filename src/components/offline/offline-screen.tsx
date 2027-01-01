"use client";

import { useSyncExternalStore } from "react";

const unchanging = () => () => {};

// The address is the person's own, not /offline, so it is read only after the page has mounted.
export function OfflineScreen() {
  const path = useSyncExternalStore(unchanging, () => window.location.pathname, () => null);
  return <main data-offline-screen={path ?? undefined}>{path}</main>;
}
