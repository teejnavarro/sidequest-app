// Light, dark, or whatever the phone is set to. The choice is kept on this phone only
// (localStorage) and shown as data-theme on <html>, which globals.css reads.
export type Theme = "system" | "light" | "dark";

const KEY = "theme";

// Anything but a known choice means "follow the phone".
export function parseTheme(value: string | null): Theme {
  return value === "light" || value === "dark" ? value : "system";
}

// Runs in <head> before the first paint, so a saved choice never flashes the other colors.
export const THEME_SCRIPT = `(function(){try{var t=localStorage.getItem("${KEY}");if(t==="light"||t==="dark")document.documentElement.setAttribute("data-theme",t)}catch(e){}})()`;

const listeners = new Set<() => void>();

function show(theme: Theme) {
  if (theme === "system") document.documentElement.removeAttribute("data-theme");
  else document.documentElement.setAttribute("data-theme", theme);
  listeners.forEach((listener) => listener());
}

export const currentTheme = (): Theme => parseTheme(document.documentElement.getAttribute("data-theme"));

// For useSyncExternalStore. Another open tab's change arrives as a storage event.
export function subscribeTheme(listener: () => void): () => void {
  const onStorage = (event: StorageEvent) => {
    if (event.key === KEY) show(parseTheme(event.newValue));
  };
  listeners.add(listener);
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

const matches = (query: string) => window.matchMedia(query).matches;
const isDark = (theme: Theme) =>
  theme === "dark" || (theme === "system" && matches("(prefers-color-scheme: dark)"));

// Saves the choice and swaps the colors. They wipe across the screen when they really change,
// the browser can do it, and the phone has not asked for less motion.
export function chooseTheme(theme: Theme) {
  try {
    if (theme === "system") localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, theme);
  } catch {
    // Storage is blocked: the choice still holds until the page is reloaded.
  }

  const dark = isDark(theme);
  const still = matches("(prefers-reduced-motion: reduce)");
  if (dark === isDark(currentTheme()) || still || !document.startViewTransition) {
    show(theme);
    return;
  }
  const root = document.documentElement;
  root.setAttribute("data-theme-swipe", dark ? "dark" : "light");
  const swipe = document.startViewTransition(() => show(theme));
  const done = () => root.removeAttribute("data-theme-swipe");
  swipe.finished.then(done, done);
}
