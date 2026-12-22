"use client";

import { useEffect, useRef } from "react";
import { sheetCloses } from "@/lib/gestures";

// A sheet that springs up from the bottom edge, over the page. It is a native modal dialog, so
// the page behind can't be reached and Escape closes it. It opens when it is put on the page.
// Tapping outside, Escape, or pulling the handle down slides it away and then calls onClose. A
// button inside can do the same with closeSheet.
export function closeSheet(event: React.MouseEvent<HTMLElement>) {
  event.currentTarget.closest("dialog")?.close();
}

export function BottomSheet({
  label,
  onClose,
  children,
}: {
  label: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const sheet = useRef<HTMLDialogElement>(null);
  const drag = useRef<{ startY: number; lastY: number; lastAt: number; velocity: number } | null>(null);

  useEffect(() => {
    const dialog = sheet.current;
    if (!dialog || dialog.open) return;
    dialog.showModal();
    dialog.focus(); // the sheet itself, so its first words are read, not its first button
  }, []);

  const close = () => sheet.current?.close();

  // The dialog is closed; let the slide finish before the form behind takes over.
  async function onClosed() {
    const moving = sheet.current?.getAnimations() ?? [];
    await Promise.allSettled(moving.map((animation) => animation.finished));
    onClose();
  }

  function onPointerDown(event: React.PointerEvent<HTMLDivElement>) {
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { startY: event.clientY, lastY: event.clientY, lastAt: event.timeStamp, velocity: 0 };
    sheet.current?.setAttribute("data-dragging", "");
  }

  function onPointerMove(event: React.PointerEvent<HTMLDivElement>) {
    const now = drag.current;
    if (!now || !sheet.current) return;
    const elapsed = Math.max(event.timeStamp - now.lastAt, 1);
    now.velocity = (event.clientY - now.lastY) / elapsed;
    now.lastY = event.clientY;
    now.lastAt = event.timeStamp;
    const pulled = event.clientY - now.startY;
    sheet.current.style.translate = `0 ${pulled > 0 ? pulled : pulled * 0.15}px`;
  }

  function release(mayClose: boolean) {
    const now = drag.current;
    if (!now || !sheet.current) return;
    drag.current = null;
    sheet.current.removeAttribute("data-dragging");
    sheet.current.style.translate = "";
    if (mayClose && sheetCloses(now.lastY - now.startY, now.velocity)) close();
  }

  return (
    <dialog
      ref={sheet}
      aria-label={label}
      tabIndex={-1}
      onClose={onClosed}
      onClick={(event) => {
        // The backdrop belongs to the dialog; anything inside has its own target.
        if (event.target === event.currentTarget) close();
      }}
      className="sheet"
    >
      <div className="flex max-h-[90dvh] flex-col">
        <div
          aria-hidden="true"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={() => release(true)}
          onPointerCancel={() => release(false)}
          className="grid min-h-11 shrink-0 cursor-grab touch-none place-items-center active:cursor-grabbing"
        >
          <span className="h-1.5 w-11 rounded-full bg-line" />
        </div>
        <div className="min-h-0 overflow-y-auto overscroll-contain px-5 pb-[calc(20px+env(safe-area-inset-bottom))]">
          {children}
        </div>
      </div>
    </dialog>
  );
}
