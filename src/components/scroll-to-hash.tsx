"use client";

import { useEffect } from "react";

// Lands on the card named in the address (/profile#payment-details). Next.js looks for it only
// once, often before it has arrived from the database. It also holds the card in place while the
// ones above it grow, for a moment or until the person touches the screen. Draws nothing.
export function ScrollToHash() {
  useEffect(() => {
    const target = document.getElementById(window.location.hash.slice(1));
    if (!target?.parentElement) return;
    const jump = () => target.scrollIntoView({ behavior: "instant", block: "start" });
    jump();
    const observer = new ResizeObserver(jump);
    observer.observe(target.parentElement);
    const inputs = ["pointerdown", "touchstart", "wheel", "keydown"];
    const stop = () => {
      observer.disconnect();
      clearTimeout(timer);
      for (const input of inputs) window.removeEventListener(input, stop);
    };
    for (const input of inputs) window.addEventListener(input, stop, { passive: true });
    const timer = setTimeout(stop, 3000);
    return stop;
  }, []);

  return null;
}
