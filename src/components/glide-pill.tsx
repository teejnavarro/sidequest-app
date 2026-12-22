// The soft blue pill behind the chosen option of an equal-width row. It is as wide as one
// column, so moving it by whole widths lands it on any option with nothing to measure. The
// parent is a one-row grid whose options sit in row 1 and are `relative`, to stay on top.
export function GlidePill({ index, className = "" }: { index: number; className?: string }) {
  return (
    <span
      aria-hidden="true"
      style={{ translate: `${Math.max(index, 0) * 100}% 0` }}
      className={`glide pointer-events-none col-start-1 row-start-1 grid ${index < 0 ? "opacity-0" : ""} ${className}`}
    >
      <span className="rounded-full bg-blue-soft" />
    </span>
  );
}
