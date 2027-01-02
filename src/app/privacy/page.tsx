import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import {
  Bell,
  ChatCircleText,
  EyeSlash,
  Key,
  Prohibit,
  SuitcaseRolling,
  Trash,
  UserCircle,
  UsersThree,
  Wallet,
} from "@phosphor-icons/react/dist/ssr";
import { getOptionalUserForPage } from "@/lib/current-user";
import { TaskBand } from "@/components/task-band";
import { cardClass, focusRing, screenClass } from "@/components/ui";

// Public on purpose (outside the proxy matcher): people read it before signing in, and
// Google asks for a public link before the sign-in app is published. The words are the same
// for everyone and never wait; only the back link and the links inside the cards depend on
// who is looking, so only they wait inside Suspense.
async function PrivacyBand() {
  const user = await getOptionalUserForPage();
  return user ? (
    <TaskBand backHref="/profile" backLabel="Profile" title="Your data and privacy" />
  ) : (
    <TaskBand backHref="/" backLabel="Sidequest" title="Your data and privacy" />
  );
}

// A signed-out visitor's page never contains what is in here.
async function SignedIn({ children }: { children: React.ReactNode }) {
  return (await getOptionalUserForPage()) ? children : null;
}

function CardLinks({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={null}>
      <SignedIn>{children}</SignedIn>
    </Suspense>
  );
}

function CardLink({ href, icon: Icon, children }: { href: string; icon: typeof Bell; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      className={`inline-flex min-h-11 items-center gap-1.5 justify-self-start text-sm font-bold text-blue-text underline underline-offset-2 ${focusRing}`}
    >
      <Icon size={14} weight="bold" aria-hidden="true" />
      {children}
    </Link>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className={`${cardClass} gap-2 px-5 py-4`}>
      <h2 className="text-[19px]">{title}</h2>
      {children}
    </section>
  );
}

const listClass = "grid list-disc gap-1.5 pl-5";

const shortVersion = [
  [EyeSlash, "Sidequest doesn't read your contacts, messages or location. It only gets the photos you pick."],
  [Key, "Google signs you in. We never see your password."],
  [UsersThree, "Only people in a trip can see its ideas, schedule, bookings and costs in the app. Anyone with its invite link can see a short preview and join."],
  [Prohibit, "No ads, no trackers of our own, and your data is never sold."],
  [Trash, "You can delete your account yourself, any time."],
] as const;

export const metadata: Metadata = { title: "Your data and privacy | Sidequest" };

export default function PrivacyPage() {
  return (
    <>
      <Suspense fallback={<TaskBand backHref="/" backLabel="Sidequest" title="Your data and privacy" />}>
        <PrivacyBand />
      </Suspense>
      <main className={screenClass}>
        <Section title="The short version">
          <ul className="grid gap-2.5">
            {shortVersion.map(([Icon, words]) => (
              <li key={words} className="flex items-start gap-2.5">
                <Icon size={20} weight="bold" aria-hidden="true" className="mt-px shrink-0 text-blue-text" />
                <span className="min-w-0">{words}</span>
              </li>
            ))}
          </ul>
        </Section>
        <Section title="What we keep">
          <ul className={listClass}>
            <li>From Google: your name, email, photo and Google&apos;s ID number for your account.</li>
            <li>
              What you add to trips: trip names, places and dates, the names of people you add, ideas, votes, the schedule,
              bookings, costs and payments.
            </li>
            <li>Payment details, QR images and receipts you add.</li>
            <li>Feedback you send, with the screen you were on and your phone and browser type.</li>
            <li>If you turn on notifications: an address your phone gives us so they can reach it.</li>
            <li>A sign-in record, so you stay signed in. It doesn&apos;t include your internet address or phone type.</li>
          </ul>
          <CardLinks>
            <CardLink href="/profile#notifications" icon={Bell}>
              Choose your notifications
            </CardLink>
            <CardLink href="/feedback" icon={ChatCircleText}>
              See the feedback you sent
            </CardLink>
          </CardLinks>
        </Section>
        <Section title="Why we keep it">
          <p>
            We use these only to run Sidequest: to sign you in, to show your trips to the people in them, to help you pay
            each other back, to send the notifications you turn on, and to fix what you report. We do this because you
            asked us to by using Sidequest. Names of people added to a trip are kept so the group can split costs.
          </p>
          <p>
            Added by a friend but never signed in? The people in that trip can see your name, and so can anyone who has
            its invite link and signs in, and the person who runs Sidequest. Write to us and we&apos;ll change or remove
            it.
          </p>
        </Section>
        <Section title="What we never ask for">
          <ul className={listClass}>
            <li>
              Card numbers, PINs, passwords or one-time codes. If anyone asks for these in Sidequest&apos;s name, it
              isn&apos;t us.
            </li>
            <li>Your contacts, messages, location or photo library.</li>
          </ul>
        </Section>
        <Section title="Who sees it">
          <ul className={listClass}>
            <li>A trip&apos;s ideas, schedule, bookings and costs: only the people in it.</li>
            <li>
              A trip&apos;s invite link: anyone who has it can see the trip&apos;s name, place, dates and who&apos;s going, and can
              join.
            </li>
            <li>Your payment details: only people in a trip with you right now.</li>
            <li>A payment receipt: only the person who paid and the person paid.</li>
            <li>
              A receipt photo on a cost: everyone in the trip right now. It stays with the trip if the person who
              added it deletes their account.
            </li>
            <li>Your email: nobody in your trips. We use it to sign you in.</li>
          </ul>
          <CardLinks>
            <CardLink href="/profile#payment-details" icon={Wallet}>
              Check your payment details
            </CardLink>
          </CardLinks>
        </Section>
        <Section title="What Sidequest's maker can see">
          <p>
            One person runs Sidequest. To fix problems, they can open the database and the image store, so they could
            see names, email addresses, trips, costs, photos and feedback there.
          </p>
          <p>
            Payment details and QR images are locked with a separate key, so they can&apos;t be read just by opening
            the database. Only the type, such as GCash, Maya or bank, can be read there. The maker looks after that
            key because the app needs it to show the details to your friends.
          </p>
          <p>We&apos;d rather tell you this than promise that nobody could ever look.</p>
        </Section>
        <Section title="What's saved on phones">
          <ul className={listClass}>
            <li>
              If you get the app, the current and upcoming trips you open in it are saved on your phone so they open with
              no signal.
            </li>
            <li>Your friends&apos; phones save your payment details the same way.</li>
            <li>
              Those details are hidden on a phone that has had no internet for 7 days. Trips a person has left are erased
              the next time they open Sidequest with internet.
            </li>
            <li>Signing out erases the trips and payment details saved on that phone.</li>
          </ul>
        </Section>
        <Section title="Companies that help run it">
          <ul className={listClass}>
            <li>
              Vercel runs the website and stores images. Its visit logs can include your internet address and the page
              address you opened.
            </li>
            <li>Neon stores the database.</li>
            <li>
              Google signs you in and shows the small maps. When a map loads, Google sees the place and your internet
              address, and may use its own cookies.
            </li>
            <li>Apple, Google or your browser&apos;s maker delivers notifications, if you turn them on.</li>
          </ul>
          <p className="text-[13px] text-muted">Some of these companies keep data outside the Philippines.</p>
        </Section>
        <Section title="How long we keep it">
          <ul className={listClass}>
            <li>Trips stay until the trip&apos;s owner deletes them. A trip only you are in is deleted with your account.</li>
            <li>Your own details stay until you change them or delete your account.</li>
            <li>After something is deleted, our database company can still restore it for a limited time.</li>
          </ul>
          <CardLinks>
            <CardLink href="/trips" icon={SuitcaseRolling}>
              Go to my trips
            </CardLink>
            <CardLink href="/profile" icon={UserCircle}>
              Change your details
            </CardLink>
          </CardLinks>
        </Section>
        <Section title="Deleting your account">
          <p>
            Go to Profile, then Delete my account. Your name, email, photo, payment details, feedback and your
            receipts are deleted. Costs and payments you were part of stay in the trip as &quot;Former member&quot;, so
            your friends&apos; balances still add up. Ideas, votes, schedule items and bookings you added stay in those
            trips too.
          </p>
          <p>Signing in again later starts a new, empty account.</p>
          <CardLinks>
            <CardLink href="/profile/delete" icon={Trash}>
              Delete my account
            </CardLink>
          </CardLinks>
        </Section>
        <p className="text-[13px] text-muted">Sidequest is for people 18 and older.</p>
        <p className="text-[13px] text-muted">
          Want to see, correct, delete or get a copy of your data, object to how it is used, or have a question? Write
          to{" "}
          <a
            href="mailto:sidequestapprho@gmail.com"
            className="font-bold text-blue-text underline underline-offset-2"
          >
            sidequestapprho@gmail.com
          </a>
          . You can also take a complaint to the National Privacy Commission.
        </p>
        <p className="text-[13px] text-muted">Updated 3 January 2027.</p>
      </main>
    </>
  );
}
