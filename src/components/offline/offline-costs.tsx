import { useEffect, useRef } from "react";
import { Bank, DeviceMobile, EyeSlash, Wallet } from "@phosphor-icons/react/dist/ssr";
import { CopyButton } from "@/components/copy-button";
import { faceClassByColor, initialsOf } from "@/components/face-color";
import { InfoNote } from "@/components/info-note";
import { MessageCard } from "@/components/offline/message-card";
import { cardClass } from "@/components/ui";
import type { StoredRecord } from "@/lib/offline/store";
import { accountLabel, accountWord, formatAccountNumber } from "@/lib/payment-input";
import type { StoredAccount } from "@/lib/saved-copy-shape";

// The stored picture, shown from memory and released when the screen closes.
function Qr({ picture, alt }: { picture: ArrayBuffer; alt: string }) {
  const image = useRef<HTMLImageElement>(null);
  useEffect(() => {
    const url = URL.createObjectURL(new Blob([picture], { type: "image/jpeg" }));
    if (image.current) image.current.src = url;
    return () => URL.revokeObjectURL(url);
  }, [picture]);
  return (
    <div className="justify-self-center rounded-[14px] border border-line bg-white p-3">
      {/* From the phone's own database, so there is nothing for the image optimizer to fetch. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img ref={image} alt={alt} width={180} height={180} className="size-[180px] object-contain" />
    </div>
  );
}

function Account({ account, owner }: { account: StoredAccount; owner: string }) {
  // The saved copy holds no text of an account that couldn't be unlocked.
  if (account.number === null) {
    return (
      <InfoNote>{`We can't show ${owner}'s ${accountWord(account.kind)} details right now. Try again later, or ask ${owner}.`}</InfoNote>
    );
  }
  const Icon = account.kind === "bank" ? Bank : DeviceMobile;
  const label = accountLabel({ kind: account.kind, bankName: account.bankName });
  return (
    <div className="grid min-w-0 gap-2.5">
      <div className="flex min-w-0 items-center gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-blue-soft text-blue-text">
          <Icon size={22} weight="bold" aria-hidden="true" />
        </span>
        <span className="grid min-w-0">
          <span className="font-bold wrap-anywhere">{label}</span>
          <span className="text-[13px] text-muted wrap-anywhere">{account.accountName}</span>
        </span>
      </div>
      <div className="flex min-w-0 items-center justify-between gap-3">
        <span className="min-w-0 text-[22px] font-bold tracking-wide tabular-nums wrap-anywhere">
          {formatAccountNumber(account.kind, account.number)}
        </span>
        <CopyButton text={account.number} label={`${label} number`} />
      </div>
      {account.qr ? <Qr picture={account.qr} alt={`${label} QR code for ${account.accountName}`} /> : null}
    </div>
  );
}

export function OfflineCosts({ record }: { record: StoredRecord }) {
  if (record.detailsErased) {
    return (
      <MessageCard
        icon={<EyeSlash size={22} weight="bold" aria-hidden="true" />}
        title="Payment details are hidden"
        text="This phone has had no internet for 7 days, so we've hidden your friends' payment details to keep them safe. They come back once you have internet."
      />
    );
  }
  const friends = record.trip.friends.filter((friend) => friend.accounts.length > 0);
  if (friends.length === 0) {
    return (
      <MessageCard
        icon={<Wallet size={22} weight="bold" aria-hidden="true" />}
        title="No payment details to show"
        text="None of your friends in this trip had added any when this phone last had internet. You need internet to see costs and balances."
      />
    );
  }
  return (
    <section className={cardClass}>
      <h2 className="text-[19px]">Pay someone back</h2>
      <p className="text-[13px] text-muted">
        You need internet to see costs and balances, but you can still pay a friend with these details.
      </p>
      <ul>
        {friends.map((friend, index) => (
          // Two friends can share a first name, and the saved copy holds no ids for them.
          <li key={index} className="border-t border-line pt-3.5 first:border-t-0">
            <div className="flex items-center gap-3">
              <span aria-hidden="true" className={`grid size-9 shrink-0 place-items-center rounded-full text-[13px] font-bold text-on-face ${faceClassByColor(friend.color)}`}>
                {initialsOf(friend.firstName)}
              </span>
              <b className="min-w-0 wrap-anywhere">{friend.firstName}</b>
            </div>
            <div className="grid gap-4 py-3.5">
              {friend.accounts.map((account, position) => (
                <Account key={position} account={account} owner={friend.firstName} />
              ))}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
