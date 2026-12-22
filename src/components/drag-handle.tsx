"use client";

import { useEffect, useLayoutEffect, useRef, useState, useTransition } from "react";
import { DotsSixVertical } from "@phosphor-icons/react/dist/ssr";
import { moveItemToDayAction } from "@/app/trips/[tripId]/schedule/actions";
import { errorClass } from "@/components/ui";
import { dropDayAt } from "@/lib/gestures";

const EDGE = 96; // how near the top or bottom of the screen starts the page scrolling
const MOVE_FAILED = "Couldn't move it. Please try again.";

const dayCards = () => [...document.querySelectorAll<HTMLElement>("[data-drop-day]")];

// Where the last item was let go. The page redraws it inside its new day's card, and that new
// row starts from here and settles into place.
let landed: { itemId: string; top: number } | null = null;

// The grip on a schedule row. Dragging it lifts the row; letting go over another day's card moves
// the item there and keeps its time. The row's own link opens the same move as a form, so the grip
// is hidden from the keyboard and screen readers. Sits inside a [data-drag-item] row.
export function DragHandle({ tripId, itemId, day }: { tripId: string; itemId: string; day: string }) {
  const grip = useRef<HTMLSpanElement>(null);
  const cancelDrag = useRef<(() => void) | null>(null);
  const [error, setError] = useState("");
  const [saving, startSaving] = useTransition();

  useLayoutEffect(() => {
    if (landed?.itemId !== itemId) return;
    const row = grip.current?.closest<HTMLElement>("[data-drag-item]");
    const from = landed.top;
    landed = null;
    if (!row || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const top = row.getBoundingClientRect().top + window.scrollY;
    row.animate([{ translate: `0 ${from - top}px` }, { translate: "0 0" }], {
      duration: 320,
      easing: "cubic-bezier(0.2, 0.8, 0.2, 1)",
    });
  }, [itemId]);

  useEffect(() => () => cancelDrag.current?.(), []);

  function onPointerDown(event: React.PointerEvent<HTMLSpanElement>) {
    const handle = event.currentTarget;
    const row = handle.closest<HTMLElement>("[data-drag-item]");
    if (!row || saving || event.button !== 0 || cancelDrag.current) return;
    event.preventDefault();
    handle.setPointerCapture(event.pointerId);
    setError("");

    const pointerId = event.pointerId;
    const startY = event.clientY + window.scrollY;
    let y = event.clientY;
    let target: string | null = null;
    let frame = 0;

    const mark = (over: string | null) => {
      for (const card of dayCards()) card.toggleAttribute("data-drop-over", card.dataset.dropDay === over);
    };

    // Every frame: scroll near an edge, keep the row under the finger, find the card below it.
    const follow = () => {
      if (y < EDGE) window.scrollBy(0, (y - EDGE) / 6);
      else if (y > window.innerHeight - EDGE) window.scrollBy(0, (y - window.innerHeight + EDGE) / 6);
      row.style.translate = `0 ${y + window.scrollY - startY}px`;
      const cards = dayCards().map((card) => {
        const { top, bottom } = card.getBoundingClientRect();
        return { day: card.dataset.dropDay ?? "", top, bottom };
      });
      const over = dropDayAt(y, cards, day);
      if (over !== target) mark(over);
      target = over;
      frame = requestAnimationFrame(follow);
    };

    const putBack = () => {
      row.removeAttribute("data-lifted");
      row.removeAttribute("data-saving");
      row.style.translate = "";
    };

    const finish = () => {
      cancelAnimationFrame(frame);
      mark(null);
      handle.removeEventListener("pointermove", onMove);
      handle.removeEventListener("pointerup", onUp);
      handle.removeEventListener("pointercancel", onCancel);
      window.removeEventListener("keydown", onKey);
      if (handle.hasPointerCapture(pointerId)) handle.releasePointerCapture(pointerId);
      cancelDrag.current = null;
    };

    const onMove = (move: PointerEvent) => {
      y = move.clientY;
    };
    const onCancel = () => {
      finish();
      putBack();
    };
    const onKey = (key: KeyboardEvent) => {
      if (key.key === "Escape") onCancel();
    };
    const onUp = () => {
      const newDay = target;
      finish();
      if (newDay === null) {
        putBack();
        return;
      }
      row.setAttribute("data-saving", "");
      landed = { itemId, top: row.getBoundingClientRect().top + window.scrollY };
      startSaving(async () => {
        let problem = MOVE_FAILED;
        try {
          problem = (await moveItemToDayAction(tripId, itemId, newDay)).error ?? "";
        } catch {
          // No connection: the same message as a failed save.
        }
        if (problem === "") return; // the redrawn page already shows it on its new day
        landed = null;
        putBack();
        setError(problem);
      });
    };

    handle.addEventListener("pointermove", onMove);
    handle.addEventListener("pointerup", onUp);
    handle.addEventListener("pointercancel", onCancel);
    window.addEventListener("keydown", onKey);
    cancelDrag.current = onCancel;
    row.setAttribute("data-lifted", "");
    frame = requestAnimationFrame(follow);
  }

  return (
    <>
      <span
        ref={grip}
        aria-hidden="true"
        onPointerDown={onPointerDown}
        className="-mr-2.5 grid min-h-11 w-11 cursor-grab touch-none place-items-center self-stretch text-muted select-none active:cursor-grabbing"
      >
        <DotsSixVertical size={20} weight="bold" />
      </span>
      <p role="alert" className={`${errorClass} col-span-2 pb-2 empty:hidden`}>
        {error}
      </p>
    </>
  );
}
