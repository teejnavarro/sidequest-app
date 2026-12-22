import type { CSSProperties } from "react";
import { Face } from "./face";
import { MAX_FACES } from "./fan-style";

// Guests (no account yet) get the plain gray circle, like on Invite people.
export type StackPerson = { id: string; name: string; image: string | null; isGuest: boolean };

// Each circle's place in the row, for the fan-out inside a `.fan` (globals.css).
const place = (index: number) => ({ "--i": index }) as CSSProperties;

type FaceStackProps = {
  people: StackPerson[];
  size?: number; // pixels, without the border
  // The border color should match what the circles sit on, for example "border-card".
  borderClass: string;
  // Decoration only: no names or alt text anywhere (used before sign-in).
  decorative?: boolean;
};

// Overlapping circles, like the landing page. At most five faces, then a "+n" circle.
export function FaceStack({ people, size = 32, borderClass, decorative = false }: FaceStackProps) {
  if (people.length === 0) return null;

  const shown = people.slice(0, MAX_FACES);
  const extra = people.length - shown.length;
  const ring = `fan-face inline-flex shrink-0 rounded-full border-2 ${borderClass} -ml-2 first:ml-0`;

  return (
    <span className="inline-flex items-center" {...(decorative ? { "aria-hidden": true } : {})}>
      {shown.map((person, index) => (
        // React keys reach the page source, so decorative circles don't use account ids.
        <span key={decorative ? index : person.id} className={ring} style={place(index)}>
          <Face
            userId={person.id}
            name={person.name}
            image={person.image}
            size={size}
            decorative={decorative}
            neutral={person.isGuest}
          />
        </span>
      ))}
      {extra > 0 ? (
        <span className={ring} style={place(shown.length)}>
          <span
            style={{ width: size, height: size, fontSize: Math.round(size * 0.36) }}
            className="inline-grid shrink-0 place-items-center rounded-full bg-chip font-bold text-ink"
            {...(decorative ? {} : { role: "img", "aria-label": `and ${extra} more` })}
          >
            +{extra}
          </span>
        </span>
      ) : null}
    </span>
  );
}
