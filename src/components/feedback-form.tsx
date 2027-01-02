"use client";

import { unstable_rethrow } from "next/navigation";
import { useActionState, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowClockwise, Bug, Check, Sparkle, WifiSlash } from "@phosphor-icons/react/dist/ssr";
import { sendFeedbackAction } from "@/app/feedback/actions";
import { ChoiceChips, Field, describedBy } from "@/components/form-fields";
import {
  cardClass,
  errorClass,
  focusRing,
  helpClass,
  inputClass,
  labelClass,
  primaryButton,
  quietButton,
} from "@/components/ui";
import { SEND_FAILED, type FeedbackFormState } from "@/lib/feedback-form-state";
import { FEEDBACK_KINDS, FEEDBACK_SCREENS, type FeedbackScreen } from "@/lib/feedback-input";

const ICONS = { bug: Bug, suggestion: Sparkle };
const OPTIONS = FEEDBACK_KINDS.map(({ value, label }) => {
  const Icon = ICONS[value];
  return { value, label, icon: <Icon size={14} weight="bold" aria-hidden="true" className="shrink-0" /> };
});
const EMPTY: FeedbackFormState = { errors: {}, values: { kind: "", message: "" }, outcome: "editing" };
const circle = "grid size-10 place-items-center rounded-full bg-blue-soft text-blue-text";

// The form for one message. Without internet the words stay in it, and nothing is ever sent
// by itself.
export function FeedbackForm({ screen, device }: { screen: FeedbackScreen | null; device: string | null }) {
  const form = useRef<HTMLFormElement>(null);
  // Made in the browser at the first try, kept for every retry and dropped after a success. A
  // kept page could otherwise reuse it, and the next message would be taken for a repeat.
  const id = useRef<string | null>(null);

  async function send(prev: FeedbackFormState, formData: FormData): Promise<FeedbackFormState> {
    try {
      const next = await sendFeedbackAction(prev, formData);
      if (next.outcome === "sent") id.current = null;
      return next;
    } catch (error) {
      unstable_rethrow(error); // a signed-out person's redirect
      const values = { kind: String(formData.get("kind") ?? ""), message: String(formData.get("message") ?? "") };
      return navigator.onLine
        ? { errors: { form: SEND_FAILED }, values, outcome: "editing" }
        : { errors: {}, values, outcome: "offline" };
    }
  }

  const [state, formAction, pending] = useActionState(send, EMPTY);
  // The id is set as the button is tapped: a second tap that waits its turn behind the first
  // must carry the same one.
  function submit(formData: FormData) {
    formData.set("id", (id.current ??= crypto.randomUUID()));
    formAction(formData);
  }
  const { errors, values, outcome } = state;
  // "Send another", or leaving the page, closes the thanks for that answer.
  const [closed, setClosed] = useState<FeedbackFormState | null>(null);
  useLayoutEffect(() => () => setClosed(state), [state]);
  const sent = outcome === "sent" && closed !== state;
  const offline = outcome === "offline";
  // The card takes the focus from the hidden form, once for each answer. Going by the answer
  // leaves the focus alone on a kept page shown again, and moves it after a second failed try.
  const card = useRef<HTMLDivElement>(null);
  const focused = useRef<FeedbackFormState | null>(null);
  useEffect(() => {
    if ((!sent && !offline) || focused.current === state) return;
    focused.current = state;
    card.current?.focus();
  }, [state, sent, offline]);
  const screenName = FEEDBACK_SCREENS.find((item) => item.value === screen)?.label;
  const help = errors.message ? undefined : "Leave out account numbers and codes.";

  return (
    <>
      {sent ? (
        <div ref={card} tabIndex={-1} role="status" className={`${cardClass} gap-3 p-5 outline-none`}>
          <span className={circle}>
            <Check size={22} weight="bold" aria-hidden="true" />
          </span>
          <h2 className="text-[19px]">Thanks, it&apos;s in</h2>
          <p>You&apos;ll see what happens to it below.</p>
          <button type="button" onClick={() => setClosed(state)} className={`${quietButton} w-full`}>
            Send another
          </button>
        </div>
      ) : null}
      {offline ? (
        <div ref={card} tabIndex={-1} role="alert" className={`${cardClass} gap-3 px-5 py-6 outline-none`}>
          <span className={circle}>
            <WifiSlash size={22} weight="bold" aria-hidden="true" />
          </span>
          <h2 className="text-[19px]">You need internet to send feedback</h2>
          <p>Your message is still here. Try again once you have internet.</p>
          <button
            type="button"
            disabled={pending}
            onClick={() => form.current?.requestSubmit()}
            className={`${quietButton} w-full`}
          >
            <ArrowClockwise size={20} weight="bold" aria-hidden="true" />
            Try again
          </button>
        </div>
      ) : null}

      <form ref={form} action={submit} hidden={sent || offline} noValidate className={`${cardClass} gap-4 p-5`}>
        <div className="grid gap-1">
          <h2 className="text-[19px]">Tell us what&apos;s off, or what&apos;s missing</h2>
          <p className={helpClass}>It goes straight to the person who makes Sidequest.</p>
        </div>
        {screen ? <input type="hidden" name="screen" value={screen} /> : null}
        <ChoiceChips name="kind" legend="What is it?" options={OPTIONS} value={values.kind} error={errors.kind} />
        <Field id="message" label="Your message" help={help} error={errors.message}>
          <textarea
            id="message"
            name="message"
            defaultValue={values.message}
            placeholder="What happened, or what would help?"
            aria-invalid={errors.message ? true : undefined}
            aria-describedby={describedBy("message", errors.message, help)}
            className={`${inputClass} min-h-28 resize-y py-3 placeholder:text-muted`}
          />
        </Field>

        <div className="grid gap-1.5 rounded-[14px] bg-chip p-3">
          <span className={labelClass}>Also sent</span>
          <ul className="grid list-disc gap-1.5 pl-5 text-[13px]">
            <li>Your name</li>
            {screenName ? <li>Screen: {screenName}</li> : null}
            {device ? <li>Phone: {device}</li> : null}
          </ul>
          <p className={helpClass}>Nothing from your trips is sent.</p>
        </div>

        <p role="alert" className={`${errorClass} empty:hidden`}>
          {errors.form}
        </p>
        <button type="submit" disabled={pending} className={`${primaryButton} w-full`}>
          Send feedback
        </button>
        <p className={helpClass}>
          About your data instead? Write to{" "}
          <a
            href="mailto:sidequestapprho@gmail.com"
            className={`font-bold wrap-anywhere text-blue-text underline underline-offset-2 ${focusRing}`}
          >
            sidequestapprho@gmail.com
          </a>
          .
        </p>
      </form>
    </>
  );
}
