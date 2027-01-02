"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { ChatCircleText, SignOut, Tray, UserCircle } from "@phosphor-icons/react/dist/ssr";
import { SignOutForm } from "@/components/sign-out-form";
import { ThemePicker } from "@/components/theme-picker";
import { focusRing } from "@/components/ui";

const MENU_ID = "account-menu";
const row = `flex min-h-11 w-full items-center gap-2.5 rounded-field px-2.5 text-[15px] font-bold hover:bg-chip ${focusRing}`;

// Your face on My trips opens this menu. It is a native popover, so tapping outside, Escape
// and returning the focus come from the browser. It grows out of the middle of the face.
export function AccountMenu({ owner, children }: { owner: boolean; children: React.ReactNode }) {
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);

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
    </>
  );
}
