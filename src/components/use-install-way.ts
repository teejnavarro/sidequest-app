"use client";

import { useSyncExternalStore } from "react";
import { currentInstallWay, subscribeInstall } from "@/lib/install";

// How this browser can get the app. Only the browser knows, so the server's answer is "no way"
// and nothing is drawn until the browser has answered.
export const useInstallWay = () => useSyncExternalStore(subscribeInstall, currentInstallWay, () => null);
