// The decisions behind the touch gestures, kept apart from the screen so they can be tested.

// How far a swiped row moves: free between closed (0) and open (-width), and heavier past
// either end, so it feels held rather than stuck.
export function swipeOffset(raw: number, width: number): number {
  if (raw > 0) return raw * 0.15;
  if (raw < -width) return -width + (raw + width) * 0.25;
  return raw;
}

// Whether a row stays open when the finger lifts. A quick flick decides by its direction
// (pixels per millisecond, negative is left); otherwise whichever end is nearer.
export function swipeStaysOpen(offset: number, velocity: number, width: number): boolean {
  if (Math.abs(velocity) > 0.4) return velocity < 0;
  return offset < -width / 2;
}

// Whether a dragged sheet closes when the finger lifts: pulled far enough, or flicked down.
export function sheetCloses(offset: number, velocity: number): boolean {
  return offset > 120 || (offset > 16 && velocity > 0.5);
}

export type DropTarget = { day: string; top: number; bottom: number };

// The day card under the finger, or null when there is none or it is the item's own day.
export function dropDayAt(y: number, targets: DropTarget[], homeDay: string): string | null {
  const hit = targets.find((target) => y >= target.top && y <= target.bottom);
  return hit && hit.day !== homeDay ? hit.day : null;
}
