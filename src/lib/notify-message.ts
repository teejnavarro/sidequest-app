import { firstNameOf } from "@/lib/display-name";

// The words of a notification. The facts have no field for an amount, a currency, an account or
// a note, so none of those can get into one.
type TripFacts = { tripId: string; tripName: string; actorName: string } & (
  | { kind: "costs"; costId: string; name: string }
  | { kind: "payments"; paymentId: string }
  | { kind: "bookings"; bookingId: string; bookingKind: "flight" | "stay"; name: string; flightNumber: string | null }
  | { kind: "schedule" }
  | { kind: "ideas"; name: string }
  | { kind: "approvals"; name: string }
  | { kind: "people" }
);
// About feedback there is no trip, and no field for the message or the reply either.
export type MessageFacts =
  | TripFacts
  | { kind: "replies" }
  | { kind: "feedback"; feedbackId: string; feedbackKind: "bug" | "suggestion"; actorName: string };

const LINE_MAX = 120;

function words(facts: TripFacts, who: string): [line: string, page: string] {
  switch (facts.kind) {
    case "costs":
      return [`${who} added ${facts.name}`, `costs/${facts.costId}`];
    case "payments":
      return [`${who} recorded a payment with you`, `costs/payments/${facts.paymentId}`];
    case "bookings":
      return [
        facts.bookingKind === "stay"
          ? `${who} added a stay: ${facts.name}`
          : `${who} added a flight: ${facts.name} ${facts.flightNumber}`,
        `bookings#booking-${facts.bookingId}`,
      ];
    case "schedule":
      return [`${who} changed the schedule`, "schedule"];
    case "ideas":
      return [`${who} added an idea: ${facts.name}`, "ideas"];
    case "approvals":
      return [`${who} approved ${facts.name}`, "ideas"];
    case "people":
      return [`${who} joined the trip`, "invite#people"];
  }
}

// At most LINE_MAX characters with the "…", never through an emoji.
function cut(line: string): string {
  const length = (value: string) => Array.from(value).length;
  if (length(line) <= LINE_MAX) return line;
  let kept = "";
  for (const { segment } of new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(line)) {
    if (length(kept + segment) > LINE_MAX - 1) break;
    kept += segment;
  }
  return `${kept.trimEnd()}…`;
}

export function messageFor(facts: MessageFacts): { title: string; line: string; url: string } {
  if (facts.kind === "replies") {
    return { title: "Sidequest", line: "You have a reply to your feedback", url: "/feedback" };
  }
  if (facts.kind === "feedback") {
    const line = `New ${facts.feedbackKind} from ${firstNameOf(facts.actorName)}`;
    return { title: "Sidequest", line: cut(line), url: `/feedback/inbox/${facts.feedbackId}` };
  }
  const [line, page] = words(facts, firstNameOf(facts.actorName));
  return { title: facts.tripName, line: cut(line), url: `/trips/${facts.tripId}/${page}` };
}
