"use client";

import { useEffect, useRef, useState } from "react";
import { dangerButton, helpClass } from "@/components/ui";

const HOLD_MS = 900; // the same time as .hold-fill in globals.css

// A click that no finger or mouse made: the keyboard, or a screen reader's own "activate". Those
// people can't press and hold, and this button only sits on pages that already ask "Delete?".
const isVirtual = (event: { width: number; height: number; pressure: number; pointerType: string }) =>
  (event.width === 0 && event.height === 0) ||
  (event.width === 1 && event.height === 1 && event.pressure === 0 && event.pointerType === "mouse");

// The red button that deletes something. A finger or mouse has to hold it until it
// fills; a short tap does nothing but point at the hint. It stays a real submit button, so it
// also works before the page's script has loaded.
export function HoldButton({
  label,
  pendingLabel,
  pending,
}: {
  label: string;
  pendingLabel: string;
  pending: boolean;
}) {
  const [holding, setHolding] = useState(false);
  const [tapped, setTapped] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const virtual = useRef(false);

  function stop() {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    setHolding(false);
  }

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  function start(event: React.PointerEvent<HTMLButtonElement>) {
    virtual.current = isVirtual(event);
    if (virtual.current || event.button !== 0) return;
    const button = event.currentTarget;
    stop();
    setHolding(true);
    timer.current = setTimeout(() => {
      stop();
      setTapped(false);
      button.form?.requestSubmit(button);
    }, HOLD_MS);
  }

  function onClick(event: React.MouseEvent<HTMLButtonElement>) {
    if (event.detail === 0 || virtual.current) return;
    event.preventDefault(); // a finger or mouse only submits by holding
    setTapped(true);
  }

  return (
    <div className="grid gap-1.5">
      <button
        type="submit"
        disabled={pending}
        onPointerDown={start}
        onPointerUp={stop}
        onPointerLeave={stop}
        onPointerCancel={stop}
        onContextMenu={(event) => event.preventDefault()}
        onClick={onClick}
        className={`${dangerButton} relative w-full overflow-hidden select-none [-webkit-touch-callout:none]`}
      >
        <span aria-hidden="true" data-holding={holding} className="hold-fill absolute inset-0 bg-owe/25" />
        <span className="relative">{pending ? pendingLabel : holding ? "Keep holding…" : label}</span>
      </button>
      <p
        role="status"
        className={`${helpClass} text-center ${tapped ? "font-bold text-ink!" : ""}`}
      >
        {tapped ? "Keep your finger on the button until it fills." : "Press and hold the button."}
      </p>
    </div>
  );
}
