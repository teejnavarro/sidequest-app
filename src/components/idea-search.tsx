"use client";

import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import { MagnifyingGlass, X } from "@phosphor-icons/react/dist/ssr";
import { focusRing } from "@/components/ui";
import { matchesSearch } from "@/lib/search-text";

export type IdeaGroup = {
  title: string;
  note?: string;
  // `text` is what the search looks through; `card` is the drawn card.
  ideas: { id: string; text: string; card: React.ReactNode }[];
};

const round = `grid size-11 shrink-0 place-items-center rounded-full ${focusRing} focus-visible:outline-offset-[-3px]!`;

// The type chips with a search button beside them, then the lists. The button widens into a
// search box over the chips. Accents and capitals don't matter ("ben thanh" finds "Bến Thành").
// Cards that don't match are hidden, not removed, so a vote just made on one is still there.
export function IdeaSearch({ filters, groups }: { filters: React.ReactNode; groups: IdeaGroup[] }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const opener = useRef<HTMLButtonElement>(null);

  const lists = groups.map((group) => {
    const found = new Set(group.ideas.filter((idea) => matchesSearch(idea.text, query)).map((idea) => idea.id));
    return { ...group, found };
  });
  const total = lists.reduce((sum, list) => sum + list.found.size, 0);
  const searching = query.trim() !== "";

  function show() {
    // Focus in the same tap, or an iPhone won't bring up its keyboard.
    flushSync(() => setOpen(true));
    input.current?.focus();
  }

  function close() {
    flushSync(() => {
      setOpen(false);
      setQuery("");
    });
    opener.current?.focus();
  }

  return (
    <>
      <div className="relative">
        <div
          inert={open}
          className={`search-fade pr-[52px] ${open ? "h-11 overflow-hidden opacity-0" : ""}`}
        >
          {filters}
        </div>
        <div
          role="search"
          className={`search-expand absolute top-0 right-0 flex overflow-hidden rounded-full ${open ? "w-full bg-card ring-1 ring-muted ring-inset" : "w-11 bg-chip"}`}
        >
          <button
            ref={opener}
            type="button"
            aria-label="Search ideas"
            aria-expanded={open}
            onClick={open ? () => input.current?.focus() : show}
            className={round}
          >
            <MagnifyingGlass size={20} weight="bold" aria-hidden="true" />
          </button>
          <div inert={!open} className="flex min-w-0 flex-1">
            <input
              ref={input}
              type="text"
              inputMode="search"
              enterKeyHint="search"
              autoComplete="off"
              aria-label="Search ideas"
              placeholder="Search ideas"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Escape") close();
              }}
              className="min-w-0 flex-1 bg-transparent text-base text-ink outline-none placeholder:text-muted"
            />
            <button type="button" aria-label="Close search" onClick={close} className={round}>
              <X size={18} weight="bold" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      <p role="status" className={searching && total === 0 ? "text-muted" : "sr-only"}>
        {!searching
          ? ""
          : total === 0
            ? `No ideas match "${query.trim()}".`
            : `${total} ${total === 1 ? "idea" : "ideas"} found`}
      </p>

      {lists.map(({ title, note, ideas, found }) => (
        <section key={title} aria-label={title} hidden={found.size === 0} className={found.size === 0 ? "" : "grid gap-3"}>
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="text-[15px]">{title}</h2>
            <p className="text-[13px] text-muted">
              <span className="tabular-nums">{found.size}</span>
              {note ? ` · ${note}` : ""}
            </p>
          </div>
          <div className="grid gap-4">
            {ideas.map((idea) => (
              <div key={idea.id} hidden={!found.has(idea.id)}>
                {idea.card}
              </div>
            ))}
          </div>
        </section>
      ))}
    </>
  );
}
