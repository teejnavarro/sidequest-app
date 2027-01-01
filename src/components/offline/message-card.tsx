import { TryAgainButton } from "@/components/try-again-button";
import { cardClass } from "@/components/ui";

// A card with only a message: the icon in a soft circle, a title and one paragraph.
export function MessageCard({
  icon,
  title,
  text,
  retry = true,
}: {
  icon: React.ReactNode;
  title: string;
  text: string;
  retry?: boolean;
}) {
  return (
    <section className={`${cardClass} justify-items-start gap-3 px-5 py-6`}>
      <span className="grid size-10 place-items-center rounded-full bg-blue-soft text-blue-text">{icon}</span>
      <h2 className="text-[19px]">{title}</h2>
      <p>{text}</p>
      {retry ? <TryAgainButton /> : null}
    </section>
  );
}
