"use client";

import Link from "next/link";
import { useLayoutEffect, useState } from "react";
import { DownloadSimple, Export, EyeSlash, Key, Prohibit, ShieldCheck, X } from "@phosphor-icons/react/dist/ssr";
import { closeInstallCardAction } from "@/app/trips/actions";
import { AppIcon } from "@/components/app-icon";
import { ChatAppNote } from "@/components/chat-app-note";
import { InstallStepsSheet } from "@/components/install-steps-sheet";
import { cardClass, focusRing, primaryButton } from "@/components/ui";
import { useInstallWay } from "@/components/use-install-way";
import { askToInstall } from "@/lib/install";

const promises = [
  { icon: EyeSlash, line: "Doesn't read your contacts, messages or location." },
  { icon: Key, line: "Google signs you in, so we never see your password." },
  { icon: Prohibit, line: "No ads, and your data is never sold." },
];

// "Get the Sidequest app", the first card on My trips (docs/design.md, "Get the app").
export function InstallCard() {
  const way = useInstallWay();
  const [closed, setClosed] = useState(false);
  const [steps, setSteps] = useState(false);

  // Next.js keeps a page you leave, so the sheet is put away with it.
  useLayoutEffect(() => () => setSteps(false), []);

  if (!way || closed) return null;

  function close() {
    setClosed(true); // at once: the server only has to remember it for next time
    closeInstallCardAction().catch(() => {});
  }

  return (
    <section className={`${cardClass} gap-3`}>
      <div className="flex items-start gap-3">
        <AppIcon variant="card" />
        <div className="grid min-w-0 flex-1 gap-0.5">
          <h2 className="text-[19px]">Get the Sidequest app</h2>
          <p className="text-[13px] text-muted">Opens like an app, and your trip still opens with no signal.</p>
        </div>
        <button
          type="button"
          aria-label="Not now"
          onClick={close}
          className={`-mt-2 -mr-2 grid size-11 shrink-0 place-items-center rounded-full ${focusRing}`}
        >
          <X size={20} weight="bold" aria-hidden="true" />
        </button>
      </div>
      <ul className="grid gap-2 text-[13px]">
        {promises.map(({ icon: LineIcon, line }) => (
          <li key={line} className="flex items-start gap-2.5">
            <LineIcon size={20} weight="bold" aria-hidden="true" className="my-0.5 shrink-0 text-blue-text" />
            <span className="min-w-0 flex-1">{line}</span>
          </li>
        ))}
      </ul>
      {way === "chat" ? (
        <ChatAppNote />
      ) : way === "android" ? (
        <button type="button" onClick={askToInstall} className={`${primaryButton} w-full`}>
          <DownloadSimple size={20} weight="bold" aria-hidden="true" />
          Get the app
        </button>
      ) : (
        <button type="button" onClick={() => setSteps(true)} className={`${primaryButton} w-full`}>
          <Export size={20} weight="bold" aria-hidden="true" />
          Show me how
        </button>
      )}
      <Link
        href="/privacy"
        className={`inline-flex min-h-11 items-center gap-1.5 justify-self-center text-sm font-bold text-blue-text underline underline-offset-2 ${focusRing}`}
      >
        <ShieldCheck size={14} weight="bold" aria-hidden="true" />
        What we keep and who sees it
      </Link>
      {steps ? <InstallStepsSheet onClose={() => setSteps(false)} /> : null}
    </section>
  );
}
