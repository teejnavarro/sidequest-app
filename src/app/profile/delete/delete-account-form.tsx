"use client";

import { ConfirmForm } from "@/components/confirm-form";
import { eraseThen } from "@/lib/offline/erase-then";
import { deleteAccountAction } from "./actions";

// What this phone saved is erased first, then the account.
// The action takes nothing from the form: it reads the session itself.
const eraseThenDelete = () => eraseThen(deleteAccountAction);

export function DeleteAccountForm() {
  return (
    <ConfirmForm
      action={eraseThenDelete}
      fields={{}}
      label="Delete my account"
      pendingLabel="Deleting…"
      tone="danger"
      hold
    />
  );
}
