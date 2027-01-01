"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { GlidePill } from "@/components/glide-pill";
import {
  AirplaneTilt,
  CalendarBlank,
  Lightbulb,
  Receipt,
} from "@phosphor-icons/react";

export const TABS = [
  { slug: "schedule", label: "Schedule", column: "col-start-1", Icon: CalendarBlank },
  { slug: "ideas", label: "Ideas", column: "col-start-2", Icon: Lightbulb },
  { slug: "bookings", label: "Bookings", column: "col-start-3", Icon: AirplaneTilt },
  { slug: "costs", label: "Costs", column: "col-start-4", Icon: Receipt },
] as const;

export const tabBarClass =
  "sticky bottom-0 grid grid-cols-4 border-t border-line bg-card pb-[env(safe-area-inset-bottom)] md:static md:order-[-1] md:mx-auto md:mt-3 md:w-[calc(100%-32px)] md:max-w-[640px] md:rounded-full md:border md:p-1 md:pb-1";

export const tabClass = (column: string, current: boolean) =>
  `relative row-start-1 ${column} grid min-h-[58px] content-center justify-items-center gap-0.5 text-xs focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-blue-text md:min-h-11 md:grid-flow-col md:justify-center md:gap-1.5 md:rounded-full md:text-sm ${
    current ? "font-bold text-blue-text" : "font-medium text-muted"
  }`;

// Bottom bar on phones, a rounded bar under the title from 768px up.
// Every tab is a real link, so each one has its own address. The bar stays put while the pages
// change, so the pill glides from the old tab to the new one.
export function TripTabs({ tripId }: { tripId: string }) {
  const pathname = usePathname();

  return (
    <nav
      aria-label="Trip sections"
      className={tabBarClass}
    >
      <GlidePill index={TABS.findIndex((tab) => pathname === `/trips/${tripId}/${tab.slug}`)} className="p-1.5 md:p-0" />
      {TABS.map(({ slug, label, column, Icon }) => {
        const href = `/trips/${tripId}/${slug}`;
        const current = pathname === href;
        return (
          <Link
            key={slug}
            href={href}
            aria-current={current ? "page" : undefined}
            className={tabClass(column, current)}
          >
            <Icon size={22} weight={current ? "fill" : "bold"} aria-hidden="true" />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
