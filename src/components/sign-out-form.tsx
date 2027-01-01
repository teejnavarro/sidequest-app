"use client";

import { signOut } from "@/app/actions";
import { eraseThen } from "@/lib/offline/erase-then";

// The one Sign out button's form: what this phone saved is erased first. Each place passes its
// own look.
export function SignOutForm({ className, children }: { className: string; children: React.ReactNode }) {
  return (
    <form action={() => eraseThen(signOut)}>
      <button type="submit" className={className}>
        {children}
      </button>
    </form>
  );
}
