import { cardClass, helpClass } from "@/components/ui";
import { getNotifySettings } from "@/lib/notify-settings";
import { isOwner } from "@/lib/owner";
import { listTripMutes } from "@/lib/trips";
import { NotificationsSwitches } from "./notifications-switches";

// The "Notifications" card on Profile: a switch for this phone, for each kind and for each trip.
export async function NotificationsCard({ userId }: { userId: string }) {
  const [settings, trips] = await Promise.all([getNotifySettings(userId), listTripMutes(userId)]);
  return (
    <section id="notifications" className={`${cardClass} scroll-mt-4 gap-3 px-5 py-4`} aria-label="Notifications">
      <div className="grid gap-1">
        <h2 className="text-[19px]">Notifications</h2>
        <p className={helpClass}>
          Pick what&apos;s worth a buzz. Amounts never show on your lock screen, and you&apos;re never notified about your
          own changes.
        </p>
      </div>
      <NotificationsSwitches
        personId={userId}
        publicKey={process.env.VAPID_PUBLIC_KEY ?? ""}
        settings={settings}
        owner={isOwner(userId)}
        trips={trips}
      />
    </section>
  );
}
