import { AirplaneTilt, Bed, Lightbulb } from "@phosphor-icons/react/dist/ssr";
import type { BookingRow } from "@/lib/booking-schedule";
import { whenLabel } from "@/lib/schedule-options";

// What is inside a schedule row, drawn by the Schedule page (inside links) and by the
// no-internet screen (with nothing to tap). No server-only code and no next/link here.

export const itemRowClass = "grid min-h-11 grid-cols-[5rem_minmax(0,1fr)] gap-x-3 gap-y-0.5 py-2.5";
// A booking's row is the same grid in a blue fill.
export const bookingRowClass =
  "-mx-2.5 grid min-h-11 grid-cols-[5rem_minmax(0,1fr)] gap-x-3 gap-y-0.5 rounded-xl bg-blue-soft px-2.5 py-2.5";

type Item = { slot: string; time: string | null; name: string; fromIdea: boolean; notes: string | null };

// When, what, and the quiet line under it.
export function ItemRowContent({ item, lastChangedBy }: { item: Item; lastChangedBy: string }) {
  return (
    <>
      <span className="text-[13px] font-bold text-blue-text tabular-nums">{whenLabel(item.slot, item.time)}</span>
      <span className="text-[15px] font-bold wrap-anywhere">{item.name}</span>
      <span className="col-start-2 text-xs text-muted wrap-anywhere">
        {item.fromIdea ? (
          <>
            <Lightbulb size={14} weight="bold" aria-hidden="true" className="mr-1 inline align-text-bottom" />
            From ideas ·{" "}
          </>
        ) : item.notes ? (
          <span className="block whitespace-pre-line">{item.notes}</span>
        ) : null}
        Last changed by {lastChangedBy}
      </span>
    </>
  );
}

export function BookingRowContent({ row }: { row: BookingRow }) {
  const Icon = row.kind === "flight" ? AirplaneTilt : Bed;
  return (
    <>
      <span className="text-[13px] font-bold text-blue-text tabular-nums">{row.when}</span>
      <span className="text-[15px] font-bold wrap-anywhere">{row.title}</span>
      {row.detail ? (
        <span className="col-start-2 text-xs text-muted wrap-anywhere">
          <Icon size={14} weight="bold" aria-hidden="true" className="mr-1 inline align-text-bottom text-blue-text" />
          {row.detail}
        </span>
      ) : null}
    </>
  );
}
