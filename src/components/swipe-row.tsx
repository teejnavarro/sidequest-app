"use client";

import { useEffect, useRef, useState } from "react";
import { swipeOffset, swipeStaysOpen } from "@/lib/gestures";

const ACTION_WIDTH = 76;

type Swipe = {
  startX: number;
  startY: number;
  from: number;
  sideways: boolean;
  offset: number;
  lastX: number;
  lastAt: number;
  velocity: number;
};

// A row that slides left to show its shortcuts. They only repeat what the row's own page offers,
// so nothing is lost for a keyboard or a mouse; while closed they can't be reached at all.
export function SwipeRow({
  actions,
  actionCount,
  children,
}: {
  actions: React.ReactNode;
  actionCount: number;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const row = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const swipe = useRef<Swipe | null>(null);
  const swiped = useRef(false);
  const width = actionCount * ACTION_WIDTH;

  // A tap anywhere else closes it, so only one row is ever open.
  useEffect(() => {
    if (!open) return;
    const onOutside = (event: PointerEvent) => {
      if (!row.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onOutside);
    return () => document.removeEventListener("pointerdown", onOutside);
  }, [open]);

  function onPointerDown(event: React.PointerEvent) {
    swiped.current = false;
    if (event.button !== 0) return;
    const from = open ? -width : 0;
    swipe.current = {
      startX: event.clientX,
      startY: event.clientY,
      from,
      sideways: false,
      offset: from,
      lastX: event.clientX,
      lastAt: event.timeStamp,
      velocity: 0,
    };
  }

  function onPointerMove(event: React.PointerEvent) {
    const now = swipe.current;
    if (!now || !content.current) return;
    const dx = event.clientX - now.startX;
    if (!now.sideways) {
      const dy = Math.abs(event.clientY - now.startY);
      if (dy > 8 && dy >= Math.abs(dx)) swipe.current = null; // scrolling the page
      if (Math.abs(dx) <= 8 || dy >= Math.abs(dx)) return;
      now.sideways = true;
      swiped.current = true;
      content.current.setPointerCapture(event.pointerId);
      content.current.setAttribute("data-dragging", "");
    }
    now.velocity = (event.clientX - now.lastX) / Math.max(event.timeStamp - now.lastAt, 1);
    now.lastX = event.clientX;
    now.lastAt = event.timeStamp;
    now.offset = swipeOffset(now.from + dx, width);
    content.current.style.translate = `${now.offset}px 0`;
  }

  function release(cancelled: boolean) {
    const now = swipe.current;
    swipe.current = null;
    if (!now?.sideways || !content.current) return;
    content.current.removeAttribute("data-dragging");
    content.current.style.translate = "";
    setOpen(cancelled ? now.from !== 0 : swipeStaysOpen(now.offset, now.velocity, width));
  }

  return (
    <div
      ref={row}
      style={{ "--swipe-width": `${width}px` } as React.CSSProperties}
      className="relative overflow-hidden"
    >
      <div
        inert={!open}
        style={{ width }}
        className="absolute inset-y-1 right-0 grid auto-cols-fr grid-flow-col gap-1 pl-1"
      >
        {actions}
      </div>
      <div
        ref={content}
        data-open={open}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={() => release(false)}
        onPointerCancel={() => release(true)}
        onDragStart={(event) => event.preventDefault()}
        onClickCapture={(event) => {
          // The end of a swipe is not a tap, and a tap on an open row closes it.
          if (!swiped.current && !open) return;
          event.preventDefault();
          event.stopPropagation();
          if (!swiped.current) setOpen(false);
          swiped.current = false;
        }}
        className="swipe-content relative touch-pan-y bg-card"
      >
        {children}
      </div>
    </div>
  );
}
