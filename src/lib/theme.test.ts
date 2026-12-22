import { afterEach, describe, expect, it, vi } from "vitest";
import { chooseTheme, THEME_SCRIPT } from "./theme";

// A small stand-in for the page: <html>'s attributes, the phone's storage and its settings.
function page(options: { saved?: string; blocked?: boolean } = {}) {
  const attributes = new Map<string, string>();
  const storage = new Map<string, string>(options.saved === undefined ? [] : [["theme", options.saved]]);
  const guard = () => {
    if (options.blocked) throw new Error("storage blocked");
  };
  vi.stubGlobal("document", {
    documentElement: {
      getAttribute: (name: string) => attributes.get(name) ?? null,
      setAttribute: (name: string, value: string) => void attributes.set(name, value),
      removeAttribute: (name: string) => void attributes.delete(name),
    },
  });
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => (guard(), storage.get(key) ?? null),
    setItem: (key: string, value: string) => (guard(), void storage.set(key, value)),
    removeItem: (key: string) => (guard(), void storage.delete(key)),
  });
  vi.stubGlobal("window", { matchMedia: () => ({ matches: false }) });
  return { shown: () => attributes.get("data-theme"), saved: () => storage.get("theme") };
}

const runScript = () => new Function(THEME_SCRIPT)();

afterEach(() => vi.unstubAllGlobals());

describe("the script that runs before the first paint", () => {
  it("shows a saved choice", () => {
    const { shown } = page({ saved: "dark" });
    runScript();
    expect(shown()).toBe("dark");
  });

  it("follows the phone when nothing useful is saved or storage is blocked", () => {
    for (const options of [{}, { saved: "purple" }, { blocked: true }]) {
      const { shown } = page(options);
      expect(runScript).not.toThrow();
      expect(shown()).toBeUndefined();
    }
  });
});

describe("chooseTheme", () => {
  it("shows and saves a choice, and Phone forgets it again", () => {
    const { shown, saved } = page();
    chooseTheme("dark");
    expect([shown(), saved()]).toEqual(["dark", "dark"]);
    chooseTheme("system");
    expect([shown(), saved()]).toEqual([undefined, undefined]);
  });

  it("still changes the colors when storage is blocked", () => {
    const { shown } = page({ blocked: true });
    chooseTheme("light");
    expect(shown()).toBe("light");
  });
});
