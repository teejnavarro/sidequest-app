import { installed } from "@/lib/offline/installed";

// Whether and how this browser can put Sidequest on the phone. The card on My trips and the
// "Get the app" menu line both ask here.
export type InstallWay = "android" | "iphone" | "chat";

// The cookie that says the card was closed on this phone. The server sets it, because Safari
// empties what a page's own script stored after 7 days without a visit.
export const INSTALL_CARD_COOKIE = "install-card";

const CHAT_APPS = /FBAN|FBAV|FB_IAB|Instagram|Viber/;
// Other iPhone browsers that also call themselves Safari.
const NOT_SAFARI = /FxiOS|EdgiOS|OPiOS|OPT\/|GSA\/|DuckDuckGo|Ddg\/|YaBrowser|Brave/;

export function installWay({
  userAgent,
  installed,
  offered,
}: {
  userAgent: string;
  installed: boolean; // this page is the installed app
  offered: boolean; // Android's install offer is in hand
}): InstallWay | null {
  // An iPad describes itself as neither, so it counts as a computer.
  if (installed || !/iPhone|Android/.test(userAgent)) return null;
  if (CHAT_APPS.test(userAgent)) return "chat";
  if (userAgent.includes("Android")) return offered ? "android" : null;
  const safari = /Version\//.test(userAgent) && /Safari\//.test(userAgent) && !NOT_SAFARI.test(userAgent);
  return safari || userAgent.includes("CriOS/") ? "iphone" : null;
}

type InstallOffer = Event & { prompt: () => Promise<unknown>; userChoice: Promise<unknown> };

declare global {
  interface Window {
    installOffer?: InstallOffer | null;
  }
}

// Runs in <head>: Android sends its offer once and early, often before React has started or on
// a page without the card, so a listener inside the card would miss it. Holding it back also
// stops Chrome's own install bar.
export const INSTALL_SCRIPT = `(function(){function tell(){window.dispatchEvent(new Event("installoffer"))}window.addEventListener("beforeinstallprompt",function(e){e.preventDefault();window.installOffer=e;tell()});window.addEventListener("appinstalled",function(){window.installOffer=null;tell()})})()`;

// For useSyncExternalStore.
export function subscribeInstall(listener: () => void): () => void {
  window.addEventListener("installoffer", listener);
  return () => window.removeEventListener("installoffer", listener);
}

export const currentInstallWay = () =>
  installWay({ userAgent: navigator.userAgent, installed: installed(), offered: Boolean(window.installOffer) });

// Opens the phone's own pop-up. Call it straight from a tap. An offer works once, so it is
// dropped afterwards, accepted or not; the browser decides when to offer again.
export async function askToInstall() {
  const offer = window.installOffer;
  if (!offer) return;
  try {
    await offer.prompt();
    await offer.userChoice;
  } catch {
    // A refused pop-up leaves an offer that can't be used, so it goes the same way.
  }
  if (window.installOffer !== offer) return;
  window.installOffer = null;
  window.dispatchEvent(new Event("installoffer"));
}
