"use client";

import { ArrowClockwise } from "@phosphor-icons/react/dist/ssr";
import { quietButton } from "@/components/ui";

// Loads the page again, for something that may work a moment later.
export function TryAgainButton() {
  return (
    <button type="button" onClick={() => window.location.reload()} className={`${quietButton} w-full`}>
      <ArrowClockwise size={20} weight="bold" aria-hidden="true" />
      Try again
    </button>
  );
}
