import { dayLabel } from "@/lib/schedule-options";

// When a copy was saved, on the phone's own clock: "today, 09:12" style parts.
export function savedWhen(savedAt: number, now: Date): { today: boolean; time: string; day: string } {
  const at = new Date(savedAt);
  const two = (value: number) => String(value).padStart(2, "0");
  return {
    today: at.toDateString() === now.toDateString(),
    time: `${two(at.getHours())}:${two(at.getMinutes())}`,
    day: dayLabel(`${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())}`),
  };
}
