"use client";

import { useEffect } from "react";
import { installed } from "@/lib/offline/installed";
import { openStore } from "@/lib/offline/store";
import { offlineSync } from "@/lib/offline/sync";

// Registers the worker that keeps the no-internet page. The installed app switches no-internet
// viewing on, and the phone remembers it, so a browser tab on the same phone doesn't switch it
// off. A tab that can't read the phone's database registers nothing, for the same reason.
async function register() {
  const app = installed();
  let on = app;
  try {
    const store = await openStore();
    try {
      if (app) await store.switchOn();
      else on = (await store.readState()).on;
    } finally {
      store.close();
    }
  } catch {
    if (!app) return;
  }
  navigator.serviceWorker
    .register(`/sw.js?v=${process.env.NEXT_PUBLIC_BUILD_ID}${on ? "&app=1" : ""}`, { updateViaCache: "none" })
    .catch(() => {}); // the app works the same without it
}

// In the root layout: once per page load, and again when the phone is back online or the app is
// looked at again.
export function OfflineStart() {
  useEffect(() => {
    const start = () => void offlineSync.sync({ start: true });
    const whenVisible = () => {
      if (document.visibilityState === "visible") offlineSync.sync({});
    };
    start();
    window.addEventListener("online", start);
    document.addEventListener("visibilitychange", whenVisible);

    // The worker is for real builds only.
    const worker = process.env.NODE_ENV === "production" && "serviceWorker" in navigator;
    if (worker) {
      if (document.readyState === "complete") register();
      else window.addEventListener("load", register, { once: true });
    }
    return () => {
      window.removeEventListener("online", start);
      document.removeEventListener("visibilitychange", whenVisible);
      window.removeEventListener("load", register);
    };
  }, []);
  return null;
}
