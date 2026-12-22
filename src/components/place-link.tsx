import { Suspense } from "react";
import { ArrowSquareOut, MapTrifold } from "@phosphor-icons/react/dist/ssr";
import { skeleton, smallQuietButton } from "@/components/ui";
import { linkLabel } from "@/lib/idea-options";
import { isShortMapsLink, mapEmbedUrl } from "@/lib/map-embed";
import { fullMapsLink } from "@/lib/short-map-link";

const mapBox = "h-48 w-full rounded-[14px] bg-chip";

// Loads only once it is nearly on screen, so a long list of ideas stays quick. The sandbox
// keeps Google's page from moving this one, and Google isn't told which page it is on.
function MapFrame({ link, name }: { link: string; name: string }) {
  const src = mapEmbedUrl(link);
  if (!src) return null;
  return (
    <iframe
      src={src}
      title={`Map of ${name}`}
      loading="lazy"
      referrerPolicy="no-referrer"
      sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox"
      className={`${mapBox} border-0`}
    />
  );
}

async function ShortLinkMap({ link, name }: { link: string; name: string }) {
  const full = await fullMapsLink(link);
  return full ? <MapFrame link={full} name={name} /> : null;
}

// The button that opens a saved link in a new tab: "Open in Google Maps", or "Open link" for
// any other site. Under a Google Maps link, a small map of the place. Used on idea and stay cards.
export function PlaceLink({ href, name }: { href: string; name: string }) {
  const label = linkLabel(href);
  const Icon = label === "Open in Google Maps" ? MapTrifold : ArrowSquareOut;
  return (
    <div className="grid gap-3">
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className={`${smallQuietButton} justify-self-start`}
      >
        <Icon size={18} weight="bold" aria-hidden="true" />
        {label}
      </a>
      {isShortMapsLink(href) ? (
        <Suspense fallback={<div aria-hidden="true" className={`${mapBox} ${skeleton}`} />}>
          <ShortLinkMap link={href} name={name} />
        </Suspense>
      ) : (
        <MapFrame link={href} name={name} />
      )}
    </div>
  );
}
