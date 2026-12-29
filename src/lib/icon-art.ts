// The approved app icon as SVG markup, on a 1024 x 1024 grid. Used by
// scripts/make-icons.mjs and the icon beside the name, so the two can't drift apart.
// Node loads this file directly: no imports, and no syntax it can't strip.
// Don't redraw or recolor the shapes.

const ROUTE =
  "M265 671 C 285 632 320 607 362 606 C 425 606 455 650 512 667 C 575 685 617 650 617 605 C 617 555 560 531 510 517 C 455 502 407 480 407 428 C 407 385 440 362 474 362 C 535 362 575 425 646 425 C 670 425 690 416 706 407";

const MAP = `<path d="M183 311 Q183 297 196 291 L359 222 V734 L214 795 Q183 804 183 776 Z" fill="#fff"/><path d="M359 222 L512 256 V768 L359 734 Z" fill="#f0f2f3"/><path d="M512 256 L666 290 V801 L512 768 Z" fill="#fff"/><path d="M666 290 L811 229 Q841 220 841 248 V714 Q841 728 828 734 L666 801 Z" fill="#f0f2f3"/><path d="M211 314 L359 252 V705 L211 767 Z" fill="#e9f3fa"/><path d="M359 252 L512 286 V739 L359 705 Z" fill="#d4e6f1"/><path d="M512 286 L666 319 V772 L512 739 Z" fill="#e9f3fa"/><path d="M666 319 L814 258 V710 L666 772 Z" fill="#d4e6f1"/>`;

const PLANE = `<g stroke-linejoin="round" stroke-width="6"><path d="M700 361 L783 337 L720 376 Z" fill="#f2a65a" stroke="#f2a65a"/><path d="M720 376 L783 337 L734 392 L724 403 Z" fill="#c97f3d" stroke="#c97f3d"/><path d="M735 392 L783 337 L762 406 Z" fill="#f2a65a" stroke="#f2a65a"/></g>`;

const route = (width: number, dash?: string) =>
  `<path d="${ROUTE}" fill="none" stroke="#f2a65a" stroke-width="${width}" stroke-linecap="round" ${dash ? `stroke-dasharray="${dash}"` : ""}/>`;

const scaled = (art: string, scale: number, x: number, y: number) =>
  `<g transform="translate(${x} ${y}) scale(${scale}) translate(${-x} ${-y})">${art}</g>`;

// The drawing gets simpler as it gets smaller. "tab" has no plane.
const ART = {
  large: MAP + route(12, "25 24.4") + PLANE,
  medium: MAP + route(18, "30 32") + scaled(PLANE, 1.35, 706, 400),
  small: MAP + route(34) + scaled(PLANE, 1.6, 700, 400),
  tab: MAP + route(58),
};

export type IconSize = keyof typeof ART;

export function iconArt(size: IconSize): string {
  return ART[size];
}

// The inside of a 1024 x 1024 icon. radius is in the same units (0 is square).
export function iconTile(size: IconSize, scale: number, radius: number): string {
  return `<rect width="1024" height="1024" rx="${radius}" fill="#1f5a78"/>${scaled(ART[size], scale, 512, 512)}`;
}

// The notification badge: the map in white with the S cut out of it.
export function iconBadge(): string {
  return `<mask id="s" maskUnits="userSpaceOnUse" x="0" y="0" width="1024" height="1024"><rect width="1024" height="1024" fill="#fff"/><path d="${ROUTE}" fill="none" stroke="#000" stroke-width="58" stroke-linecap="round"/></mask><path d="M183 311 Q183 297 196 291 L359 222 L512 256 L666 290 L811 229 Q841 220 841 248 V714 Q841 728 828 734 L666 801 L512 768 L359 734 L214 795 Q183 804 183 776 Z" fill="#fff" mask="url(#s)"/>`;
}
