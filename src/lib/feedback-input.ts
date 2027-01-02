import { isBlankLooking } from "@/lib/display-name";

// What a message and the owner's answer must be. Plain functions, so the form can use the lists too.

export const FEEDBACK_KINDS = [
  { value: "bug", label: "Bug" },
  { value: "suggestion", label: "Suggestion" },
] as const;
export const FEEDBACK_STATUSES = [
  { value: "new", label: "New" },
  { value: "planned", label: "Planned" },
  { value: "fixed", label: "Fixed" },
  { value: "not-planned", label: "Not planned" },
] as const;
export const FEEDBACK_SCREENS = [
  { value: "trips", label: "My trips" },
  { value: "schedule", label: "Schedule" },
  { value: "ideas", label: "Ideas" },
  { value: "bookings", label: "Bookings" },
  { value: "costs", label: "Costs" },
  { value: "profile", label: "Profile" },
] as const;

export type FeedbackKind = (typeof FEEDBACK_KINDS)[number]["value"];
export type FeedbackStatus = (typeof FEEDBACK_STATUSES)[number]["value"];
export type FeedbackScreen = (typeof FEEDBACK_SCREENS)[number]["value"];

const MESSAGE_MAX = 1000;
const REPLY_MAX = 500;

export const kindLabel = (kind: FeedbackKind) => FEEDBACK_KINDS.find((item) => item.value === kind)!.label;

function valueIn<V extends string>(list: readonly { value: V }[], value: unknown): V | null {
  return list.find((item) => item.value === value)?.value ?? null;
}

// A browser posts a text box's line break as two characters; it counts as one.
function clean(value: unknown) {
  const text = typeof value === "string" ? value.replace(/\r\n/g, "\n").trim() : "";
  return { text, length: Array.from(text).length };
}

export function readScreen(value: unknown): FeedbackScreen | null {
  return valueIn(FEEDBACK_SCREENS, value);
}

export function validateFeedback(raw: { kind: unknown; message: unknown }):
  | { ok: true; value: { kind: FeedbackKind; message: string } }
  | { ok: false; errors: { kind?: string; message?: string } } {
  const kind = valueIn(FEEDBACK_KINDS, raw.kind);
  const { text, length } = clean(raw.message);
  const errors: { kind?: string; message?: string } = {};
  if (!kind) errors.kind = "Pick Bug or Suggestion first.";
  if (isBlankLooking(text)) {
    errors.message = "Write a few words first.";
  } else if (length > MESSAGE_MAX) {
    const count = (n: number) => n.toLocaleString("en-US");
    errors.message = `Your message is ${count(length)} characters. The most you can send is ${count(MESSAGE_MAX)}.`;
  }
  if (!kind || errors.message) return { ok: false, errors };
  return { ok: true, value: { kind, message: text } };
}

// Null for anything the inbox's own form can't send. An empty reply means there is none.
export function validateAnswer(raw: {
  status: unknown;
  reply: unknown;
}): { status: FeedbackStatus; reply: string | null } | null {
  const status = valueIn(FEEDBACK_STATUSES, raw.status);
  const { text, length } = clean(raw.reply);
  if (!status || length > REPLY_MAX) return null;
  return { status, reply: isBlankLooking(text) ? null : text };
}
