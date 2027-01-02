import type { Icon } from "@phosphor-icons/react";
import { Info } from "@phosphor-icons/react/dist/ssr";

// The quiet chip note that stands where something can't be shown.
export function InfoNote({
  icon: NoteIcon = Info,
  tone = "chip",
  children,
}: {
  icon?: Icon;
  tone?: "chip" | "blue"; // "blue" is the soft blue, for something the person can do about it
  children: React.ReactNode;
}) {
  return (
    <p
      className={`flex items-start gap-2.5 rounded-field px-3 py-2.5 text-[13px] ${tone === "blue" ? "bg-blue-soft" : "bg-chip"}`}
    >
      <NoteIcon size={18} weight="bold" aria-hidden="true" className="mt-px shrink-0 text-blue-text" />
      <span className="min-w-0 wrap-anywhere">{children}</span>
    </p>
  );
}
