// What a person can be notified about, in the order the Notifications card lists them. No
// imports, so the browser can use it. Each kind is also the name of its notify_setting column.

const LIMITED = "At most one every 30 minutes for each trip";

export const NOTIFY_KINDS = [
  { kind: "costs", label: "Costs you're part of", note: null, group: "you", byDefault: true },
  { kind: "payments", label: "Payments to or from you", note: null, group: "you", byDefault: true },
  { kind: "replies", label: "Replies to your feedback", note: null, group: "you", byDefault: true },
  // Only the owner has this one: the card leaves it out for everyone else.
  { kind: "feedback", label: "New feedback", note: "Only you see this one", group: "you", byDefault: true },
  { kind: "bookings", label: "New bookings", note: null, group: "trip", byDefault: false },
  { kind: "schedule", label: "Schedule changes", note: LIMITED, group: "trip", byDefault: false },
  { kind: "ideas", label: "New ideas", note: LIMITED, group: "trip", byDefault: false },
  { kind: "approvals", label: "Approved ideas", note: null, group: "trip", byDefault: false },
  { kind: "people", label: "New people", note: null, group: "trip", byDefault: false },
] as const;

export type NotifyKind = (typeof NOTIFY_KINDS)[number]["kind"];

export function isNotifyKind(value: unknown): value is NotifyKind {
  return NOTIFY_KINDS.some((entry) => entry.kind === value);
}
