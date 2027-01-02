"use client";

import { Check, Copy } from "@phosphor-icons/react/dist/ssr";
import { useCopy } from "@/components/copy-button";
import { InfoNote } from "@/components/info-note";
import { primaryButton } from "@/components/ui";

// What someone inside a chat app can do: the app can't be added from there. The card and the
// menu's sheet both show this.
export function ChatAppNote() {
  const { state, copy } = useCopy();
  const Icon = state === "copied" ? Check : Copy;

  return (
    <>
      <InfoNote tone="blue">
        You&apos;re inside a chat app. Open Sidequest in Safari or Chrome first, then get the app from there.
      </InfoNote>
      <button type="button" onClick={() => copy(`${location.origin}/trips`)} className={`${primaryButton} w-full`}>
        <Icon size={20} weight="bold" aria-hidden="true" className={state === "copied" ? "badge-pop" : ""} />
        <span aria-live="polite">
          {state === "copied" ? "Copied" : state === "failed" ? "Couldn't copy" : "Copy the link"}
        </span>
      </button>
    </>
  );
}
