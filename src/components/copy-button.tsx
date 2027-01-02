"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { Check, Copy } from "@phosphor-icons/react/dist/ssr";
import { smallQuietButton } from "@/components/ui";

// Copies some text and says how it went for two seconds. A phone that refuses gives "failed",
// so a button never pretends.
export function useCopy() {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Next.js keeps a page you leave, so the answer is put away with it.
  useLayoutEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
      setState("idle");
    },
    [],
  );

  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setState("copied");
    } catch {
      setState("failed");
    }
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setState("idle"), 2000);
  }

  return { state, copy };
}

// A small quiet button that copies some text (the account number, digits only) and says
// "Copied" for two seconds.
export function CopyButton({ text, label }: { text: string; label: string }) {
  const { state, copy } = useCopy();

  const Icon = state === "copied" ? Check : Copy;
  return (
    <button type="button" onClick={() => copy(text)} aria-label={`Copy ${label}`} className={`${smallQuietButton} shrink-0`}>
      <Icon size={18} weight="bold" aria-hidden="true" className={state === "copied" ? "badge-pop" : ""} />
      <span aria-live="polite">{state === "copied" ? "Copied" : state === "failed" ? "Couldn't copy" : "Copy"}</span>
    </button>
  );
}
