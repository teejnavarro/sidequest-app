import { IdeaTypeIcon } from "@/components/idea-type";
import { dayLabel } from "@/lib/schedule-options";
import { similarIdeas, type IdeaName } from "@/lib/similar-ideas";

const quiet = "text-[13px] text-[color-mix(in_srgb,var(--ink)_82%,var(--blue-soft))]";

// Under the name box on Add an idea: places the trip already has that look like the one being
// typed. Only a hint, with nothing to tap, so the typed text can't be lost.
export function SimilarIdeasHint({ typed, ideas }: { typed: string; ideas: IdeaName[] }) {
  const { top, more } = similarIdeas(typed, ideas);

  return (
    // Stays on the page while empty, so screen readers hear the panel arrive.
    <div role="status" className="empty:sr-only">
      {top.length > 0 ? (
        <div className="grid gap-1 rounded-[14px] bg-blue-soft px-3.5 py-3">
          <p className="text-[13px] font-bold">
            {top.length === 1 && more === 0 ? "Already in this trip?" : "These look close to your idea"}
          </p>
          <ul className="divide-y divide-blue-text/22">
            {top.map((idea) => (
              <li key={idea.id} className="flex min-w-0 items-center gap-3 py-2">
                <span className="grid size-9 shrink-0 place-items-center rounded-full bg-card text-blue-text">
                  <IdeaTypeIcon type={idea.type} size={19} />
                </span>
                <span className="grid min-w-0">
                  <span className="min-w-0 font-bold wrap-anywhere">{idea.name}</span>
                  <span className={quiet}>Added by {idea.addedBy}</span>
                  {idea.day ? (
                    <span className="text-[13px] font-bold text-blue-text">
                      On the schedule, {dayLabel(idea.day)}
                    </span>
                  ) : null}
                </span>
              </li>
            ))}
          </ul>
          {more > 0 ? <p className={quiet}>And {more} more in this trip.</p> : null}
          <p className={quiet}>Different place? Keep going.</p>
        </div>
      ) : null}
    </div>
  );
}
