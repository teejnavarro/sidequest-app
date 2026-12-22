import type { CSSProperties } from "react";

// The most faces a stack shows before its "+n" circle.
export const MAX_FACES = 5;

// What the fan-out in globals.css needs: how many circles there are and how far each one moves.
// Four or more move less, so on a small phone they never reach the button beside them.
export function fanStyle(people: number): CSSProperties {
  const circles = Math.min(people, MAX_FACES + 1);
  return { "--n": circles, "--spread": circles <= 3 ? "12px" : "6px" } as CSSProperties;
}
