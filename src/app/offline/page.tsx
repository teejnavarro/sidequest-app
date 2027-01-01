import type { Metadata } from "next";
import { OfflineScreen } from "@/components/offline/offline-screen";

export const metadata: Metadata = { title: "No internet | Sidequest", robots: { index: false } };

// Public, static and empty: the service worker keeps this page and shows it at the address the
// person asked for. Everything it shows is read on the phone.
export default function OfflinePage() {
  return <OfflineScreen />;
}
