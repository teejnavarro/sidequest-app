"use client";

import Link from "next/link";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ChatCircleText, DownloadSimple, SignOut, Tray, UserCircle } from "@phosphor-icons/react/dist/ssr";
import { AppIcon } from "@/components/app-icon";
import { BottomSheet, closeSheet } from "@/components/bottom-sheet";
import { ChatAppNote } from "@/components/chat-app-note";
import { InstallStepsSheet } from "@/components/install-steps-sheet";
import { SignOutForm } from "@/components/sign-out-form";
import { ThemePicker } from "@/components/theme-picker";
import { focusRing, quietButton } from "@/components/ui";
import { useInstallWay } from "@/components/use-install-way";
import { askToInstall } from "@/lib/install";

const MENU_ID = "account-menu";
const row = `flex min-h-11 w-full items-center gap-2.5 rounded-field px-2.5 text-[15px] font-bold hover:bg-chip ${focusRing}`;

// Your face on My trips opens this menu. It is a native popover, so tapping outside, Escape
// and returning the focus come from the browser. It grows out of the middle of the face.
export function AccountMenu({ owner, children }: { owner: boolean; children: React.ReactNode }) {
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const way = useInstallWay();
  const [sheet, setSheet] = useState<"iphone" | "chat" | null>(null);

  // Next.js keeps a page you leave, so an open sheet is put away with it.
  useLayoutEffect(() => () => setSheet(null), []);

  function getApp() {
    // First, so the keyboard's place is back on the face when a sheet remembers it.
    menu.current?.hidePopover();
    if (way === "android") askToInstall();
    else setSheet(way);
  }

  function place() {
    if (!trigger.current || !menu.current) return;
    const face = trigger.current.getBoundingClientRect();
    const gap = 8;
    const style = menu.current.style;
    style.setProperty("--menu-top", `${face.bottom + window.scrollY + gap}px`);
    style.setProperty("--menu-right", `${document.documentElement.clientWidth - face.right}px`);
    style.setProperty("--origin", `calc(100% - ${face.width / 2}px) ${-gap - face.height / 2}px`);
  }

  // Turning the phone moves the face, so the open menu follows it.
  useEffect(() => {
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, []);

  return (
    <>
      <button
        ref={trigger}
        type="button"
        popoverTarget={MENU_ID}
        aria-label="Open your menu"
        className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-on-band"
      >
        {children}
      </button>
      <div
        ref={menu}
        id={MENU_ID}
        popover="auto"
        role="group"
        aria-label="Your menu"
        onBeforeToggle={place}
        className="origin-menu w-72 max-w-[calc(100vw-32px)] rounded-card border border-line bg-card p-3 text-ink"
      >
        <div className="grid gap-2">
          <Link href="/profile" className={row}>
            <UserCircle size={20} weight="bold" aria-hidden="true" />
            Profile
          </Link>
          {way ? (
            <button type="button" onClick={getApp} className={row}>
              <DownloadSimple size={20} weight="bold" aria-hidden="true" />
              Get the app
            </button>
          ) : null}
          <Link href="/feedback?from=trips" className={row}>
            <ChatCircleText size={20} weight="bold" aria-hidden="true" />
            Send feedback
          </Link>
          {owner ? (
            <Link href="/feedback/inbox" className={row}>
              <Tray size={20} weight="bold" aria-hidden="true" />
              Feedback inbox
            </Link>
          ) : null}
          <div className="border-y border-line px-2.5 py-3">
            <ThemePicker />
          </div>
          <SignOutForm className={row}>
            <SignOut size={20} weight="bold" aria-hidden="true" />
            Sign out
          </SignOutForm>
        </div>
      </div>
      {/* Beside the menu, never inside it: a closed popover hides what it holds. */}
      {sheet === "iphone" ? <InstallStepsSheet onClose={() => setSheet(null)} /> : null}
      {sheet === "chat" ? (
        <BottomSheet label="Get the Sidequest app" onClose={() => setSheet(null)}>
          <div className="grid gap-3.5">
            <div className="flex min-w-0 items-center gap-3">
              <AppIcon variant="large" />
              <h2 className="min-w-0 text-[19px]">Get the Sidequest app</h2>
            </div>
            <ChatAppNote />
            <button type="button" onClick={closeSheet} className={`${quietButton} w-full`}>
              Close
            </button>
          </div>
        </BottomSheet>
      ) : null}
    </>
  );
}
