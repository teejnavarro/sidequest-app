"use client";

import { useSyncExternalStore } from "react";
import { DeviceMobile, Moon, Sun } from "@phosphor-icons/react/dist/ssr";
import { GlidePill } from "@/components/glide-pill";
import { chooseTheme, currentTheme, subscribeTheme, type Theme } from "@/lib/theme";

const OPTIONS = [
  { value: "system", label: "Phone", column: "col-start-1", Icon: DeviceMobile },
  { value: "light", label: "Light", column: "col-start-2", Icon: Sun },
  { value: "dark", label: "Dark", column: "col-start-3", Icon: Moon },
] as const;

// Light, dark, or the phone's own setting. Real radio buttons under a gliding pill.
export function ThemePicker() {
  const theme = useSyncExternalStore<Theme>(subscribeTheme, currentTheme, () => "system");

  return (
    <fieldset className="min-w-0 border-0 p-0">
      <legend className="mb-1.5 p-0 text-[13px] font-bold text-muted">Colors</legend>
      <div className="grid grid-cols-3 rounded-full bg-chip p-1">
        <GlidePill index={OPTIONS.findIndex((option) => option.value === theme)} />
        {OPTIONS.map(({ value, label, column, Icon }) => (
          <label key={value} className={`relative row-start-1 ${column}`}>
            <input
              type="radio"
              name="theme"
              value={value}
              checked={theme === value}
              onChange={() => chooseTheme(value)}
              className="peer absolute inset-0 size-full cursor-pointer opacity-0"
            />
            <span className="flex min-h-11 items-center justify-center gap-1.5 rounded-full px-2 text-sm font-bold peer-checked:text-blue-text peer-focus-visible:outline-2 peer-focus-visible:outline-blue-text">
              <Icon size={18} weight="bold" aria-hidden="true" />
              {label}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
