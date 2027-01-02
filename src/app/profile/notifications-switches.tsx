"use client";

import { useEffect, useId, useOptimistic, useState, useTransition } from "react";
import { Export } from "@phosphor-icons/react/dist/ssr";
import { InfoNote } from "@/components/info-note";
import { InstallStepsSheet } from "@/components/install-steps-sheet";
import { Switch } from "@/components/switch";
import { errorClass, helpClass, quietButton, skeleton } from "@/components/ui";
import { cardState } from "@/lib/notify-card-state";
import { NOTIFY_KINDS, type NotifyKind } from "@/lib/notify-kinds";
import { installed } from "@/lib/offline/installed";
import { phoneNotifications } from "@/lib/offline/phone-notifications";
import { setKindAction, setTripMutedAction } from "./notifications/actions";

type PhoneState = ReturnType<typeof cardState> | "failed";

// What this phone can do and whether notifications are on, as things are now.
async function readPhoneState(personId: string): Promise<PhoneState> {
  const agent = navigator.userAgent;
  // An iPad says it is a Macintosh, so it is told apart by its touch screen.
  const iphone = /iPhone|iPad|iPod/.test(agent) || (agent.includes("Macintosh") && navigator.maxTouchPoints > 1);
  const supported = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  return cardState({
    iphone,
    installed: installed(),
    supported,
    permission: supported ? Notification.permission : "default",
    on: supported ? await phoneNotifications.isOn(personId).catch(() => false) : false,
  });
}

function Row({
  label,
  note,
  on,
  disabled,
  onToggle,
}: {
  label: string;
  note?: string | null;
  on: boolean;
  disabled?: boolean;
  onToggle: () => void;
}) {
  const id = useId();
  return (
    <div className="flex min-h-14 min-w-0 items-center justify-between gap-3 py-2">
      <span className="grid min-w-0 flex-1">
        <span id={`${id}-label`} className="font-bold wrap-anywhere">
          {label}
        </span>
        {note ? (
          <span id={`${id}-note`} className="text-[13px] text-muted">
            {note}
          </span>
        ) : null}
      </span>
      <Switch
        on={on}
        labelId={`${id}-label`}
        noteId={note ? `${id}-note` : undefined}
        disabled={disabled}
        onToggle={onToggle}
      />
    </div>
  );
}

// A switch that changes at once, saves, and goes back if the save fails.
function SavedRow({
  label,
  note,
  on,
  save,
}: {
  label: string;
  note?: (on: boolean) => string | null;
  on: boolean;
  save: (on: boolean) => Promise<unknown>;
}) {
  const [shown, setShown] = useOptimistic(on);
  const [, startTransition] = useTransition();
  return (
    <Row
      label={label}
      note={note?.(shown)}
      on={shown}
      onToggle={() =>
        startTransition(async () => {
          setShown(!shown);
          await save(!shown).catch(() => {}); // a save that failed leaves `on` as it was
        })
      }
    />
  );
}

const GROUPS = [
  { group: "you", title: "About you" },
  { group: "trip", title: "About the trip" },
] as const;

export function NotificationsSwitches({
  personId,
  publicKey,
  settings,
  owner,
  trips,
}: {
  personId: string;
  publicKey: string;
  settings: Record<NotifyKind, boolean>;
  owner: boolean;
  trips: { id: string; name: string; muted: boolean }[];
}) {
  const [phone, setPhone] = useState<PhoneState | null>(null); // null until the phone is read
  const [busy, setBusy] = useState(false);
  const [showSteps, setShowSteps] = useState(false);

  useEffect(() => {
    let gone = false;
    async function read() {
      const state = await readPhoneState(personId);
      if (gone) return;
      // "Couldn't turn on" stays until the phone's state is something else than off.
      setPhone((before) => (before === "failed" && state === "off" ? before : state));
      // Brings back a row the server lost. A failure changes nothing here.
      if (state === "on") phoneNotifications.registerAgain(personId).catch(() => {});
    }
    const whenVisible = () => {
      if (document.visibilityState === "visible") read();
    };
    read();
    document.addEventListener("visibilitychange", whenVisible);
    return () => {
      gone = true;
      document.removeEventListener("visibilitychange", whenVisible);
    };
  }, [personId]);

  async function turnOn() {
    // Asked first thing in the tap: a phone only shows its question then.
    const asked = Notification.requestPermission();
    setBusy(true);
    try {
      const permission = await asked;
      if (permission === "granted") {
        await phoneNotifications.turnOn(personId, publicKey);
        setPhone("on");
      } else {
        setPhone(permission === "denied" ? "blocked" : "off");
      }
    } catch {
      setPhone("failed");
    }
    setBusy(false);
  }

  async function turnOff() {
    setBusy(true);
    const done = await phoneNotifications.turnOff(personId).catch(() => false);
    if (done) setPhone("off");
    setBusy(false);
  }

  if (phone === null) return <div aria-hidden="true" className={`h-14 rounded-field bg-chip ${skeleton}`} />;

  if (phone === "unsupported") {
    return <InfoNote>This browser can&apos;t show Sidequest&apos;s notifications. On Android, open Sidequest in Chrome.</InfoNote>;
  }

  if (phone === "iphone") {
    return (
      <>
        <InfoNote tone="blue">On iPhone, notifications work once Sidequest is on your home screen.</InfoNote>
        <button type="button" onClick={() => setShowSteps(true)} className={`${quietButton} w-full`}>
          <Export size={20} weight="bold" aria-hidden="true" />
          Show me how
        </button>
        {showSteps ? <InstallStepsSheet onClose={() => setShowSteps(false)} /> : null}
      </>
    );
  }

  const on = phone === "on";
  return (
    <>
      <div className={phone === "blocked" ? "[&_button]:opacity-45" : undefined}>
        <Row
          label="On this phone"
          note={phone === "blocked" ? "Blocked by your phone" : on ? "On" : "Off"}
          on={on}
          disabled={busy || phone === "blocked"}
          onToggle={on ? turnOff : turnOn}
        />
      </div>
      {phone === "off" ? <p className={helpClass}>Your phone will ask you to allow it.</p> : null}
      {phone === "failed" ? (
        <p role="alert" className={errorClass}>
          Couldn&apos;t turn on notifications. Please try again.
        </p>
      ) : null}
      {phone === "blocked" ? (
        <InfoNote>
          You blocked notifications for Sidequest before. Allow them in your phone&apos;s settings, then come back here.
        </InfoNote>
      ) : null}
      {on ? (
        <>
          {GROUPS.map(({ group, title }) => (
            <div key={group} className="grid">
              <h3 className="mt-2 text-[17px]">{title}</h3>
              <div className="divide-y divide-line">
                {NOTIFY_KINDS.filter((entry) => entry.group === group && (owner || entry.kind !== "feedback")).map(({ kind, label, note }) => (
                  <SavedRow
                    key={kind}
                    label={label}
                    note={() => note}
                    on={settings[kind]}
                    save={async (next) => setKindAction(kind, next)}
                  />
                ))}
              </div>
            </div>
          ))}
          {trips.length > 0 ? (
            <div className="grid">
              <h3 className="mt-1 text-[17px]">Trips</h3>
              <p className={helpClass}>Switch one off to mute everything from it. Only you are affected.</p>
              <div className="divide-y divide-line">
                {trips.map((trip) => (
                  <SavedRow
                    key={trip.id}
                    label={trip.name}
                    note={(shown) => (shown ? null : "Muted")}
                    on={!trip.muted}
                    save={async (next) => setTripMutedAction(trip.id, !next)}
                  />
                ))}
              </div>
            </div>
          ) : null}
        </>
      ) : null}
    </>
  );
}
