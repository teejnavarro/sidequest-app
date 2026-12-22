"use client";

import { useState } from "react";
import { fanStyle } from "@/components/fan-style";

// The faces on the trip header. A tap (or a mouse over them) fans them out so each one can be
// seen in full; another tap closes them. The names are read from the faces themselves.
export function FaceFan({ count, children }: { count: number; children: React.ReactNode }) {
  const [fanned, setFanned] = useState(false);
  return (
    <button
      type="button"
      aria-expanded={fanned}
      onClick={() => setFanned((now) => !now)}
      data-fanned={fanned}
      style={fanStyle(count)}
      className="fan flex min-h-11 min-w-0 items-center gap-2 rounded-full text-left text-[13px] text-band-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-on-band"
    >
      {children}
    </button>
  );
}
