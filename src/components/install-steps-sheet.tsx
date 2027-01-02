"use client";

import { Check, Export, GoogleLogo, PlusSquare } from "@phosphor-icons/react/dist/ssr";
import { AppIcon } from "@/components/app-icon";
import { BottomSheet, closeSheet } from "@/components/bottom-sheet";
import { InfoNote } from "@/components/info-note";
import { quietButton } from "@/components/ui";

const TITLE = "Add it from the Share menu";

const steps = [
  {
    icon: Export,
    title: "Tap Share",
    line: "In Safari it's at the bottom of the screen, or behind the three dots. In Chrome it's next to the address.",
  },
  { icon: PlusSquare, title: "Tap Add to Home Screen", line: "Scroll down the list if you don't see it." },
  { icon: Check, title: "Tap Add", line: "Sidequest appears with your other apps." },
];

// How to put Sidequest on an iPhone's Home Screen.
export function InstallStepsSheet({ onClose }: { onClose: () => void }) {
  return (
    <BottomSheet label={TITLE} onClose={onClose}>
      <div className="grid gap-3.5">
        <div className="flex min-w-0 items-center gap-3">
          <AppIcon variant="large" />
          <h2 className="min-w-0 text-[19px]">{TITLE}</h2>
        </div>
        <ol className="divide-y divide-line">
          {steps.map(({ icon: StepIcon, title, line }) => (
            <li key={title} className="grid grid-cols-[40px_minmax(0,1fr)] items-center gap-3 py-2.5">
              <span className="grid size-10 place-items-center rounded-full bg-blue-soft text-blue-text">
                <StepIcon size={22} weight="bold" aria-hidden="true" />
              </span>
              <span className="grid min-w-0">
                <span className="font-bold">{title}</span>
                <span className="text-[13px] text-muted">{line}</span>
              </span>
            </li>
          ))}
        </ol>
        <InfoNote icon={GoogleLogo}>You may need to sign in with Google once more inside the app.</InfoNote>
        <button type="button" onClick={closeSheet} className={`${quietButton} w-full`}>
          Close
        </button>
      </div>
    </BottomSheet>
  );
}
