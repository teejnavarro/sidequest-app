import { focusRing } from "@/components/ui";

// An on/off switch: a 52 by 32px pill inside a 44px tap area. Its name comes from the row's
// label, and aria-checked says on or off.
export function Switch({
  on,
  labelId,
  noteId,
  disabled = false,
  onToggle,
}: {
  on: boolean;
  labelId: string;
  noteId?: string;
  disabled?: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-labelledby={labelId}
      aria-describedby={noteId}
      disabled={disabled}
      onClick={onToggle}
      className={`-my-1.5 grid min-h-11 shrink-0 cursor-pointer place-items-center rounded-full disabled:cursor-default ${focusRing}`}
    >
      <span
        aria-hidden="true"
        className={`relative block h-8 w-13 rounded-full border-2 ${on ? "border-band bg-band" : "border-muted bg-chip"}`}
      >
        <span
          className={`absolute top-1 size-5 rounded-full motion-safe:transition-[left] ${on ? "left-6 bg-white" : "left-1 bg-muted"}`}
        />
      </span>
    </button>
  );
}
