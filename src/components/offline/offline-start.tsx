"use client";

import { useEffect } from "react";
import { installed } from "@/lib/offline/installed";

// In the root layout. Registers the worker that keeps the no-internet page, in real builds only.
export function OfflineStart() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    const register = () => {
      const app = installed() ? "&app=1" : "";
      navigator.serviceWorker
        .register(`/sw.js?v=${process.env.NEXT_PUBLIC_BUILD_ID}${app}`, { updateViaCache: "none" })
        .catch(() => {}); // the app works the same without it
    };
    if (document.readyState === "complete") register();
    else window.addEventListener("load", register, { once: true });
    return () => window.removeEventListener("load", register);
  }, []);
  return null;
}
