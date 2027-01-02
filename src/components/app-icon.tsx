import { iconArt, iconTile } from "@/lib/icon-art";

// The icon beside the name: the map alone on the colored band, or with its blue square
// elsewhere. "large" is the 48px square, with the drawing made for that size. Decoration, so
// screen readers hear only the name. The markup is fixed text.
export function AppIcon({ variant }: { variant: "bare" | "tile" | "large" }) {
  const bare = variant === "bare";
  const large = variant === "large";
  return (
    <svg
      aria-hidden="true"
      className="flex-none"
      width={bare ? 34 : large ? 48 : 36}
      height={bare ? 31 : large ? 48 : 36}
      viewBox={bare ? "170 200 685 620" : "0 0 1024 1024"}
      dangerouslySetInnerHTML={{
        __html: bare ? iconArt("small") : iconTile(large ? "medium" : "small", large ? 1.16 : 1.3, 0.225 * 1024),
      }}
    />
  );
}
