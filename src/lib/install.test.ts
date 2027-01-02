import { afterEach, describe, expect, it, vi } from "vitest";

const loaded = await import("./install").catch((error: unknown) => String(error));

function install() {
  if (typeof loaded === "string") return expect.fail(`src/lib/install.ts can't be used: ${loaded}`);
  return loaded;
}

const WEBKIT = "AppleWebKit/537.36 (KHTML, like Gecko)";
const CHROME = "Chrome/143.0.0.0";
const ANDROID = `Mozilla/5.0 (Linux; Android 15; SM-S918B) ${WEBKIT}`;
const ANDROID_IN_APP = `${ANDROID} Version/4.0 ${CHROME} Mobile Safari/537.36`;
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)";
const IPAD = "Mozilla/5.0 (iPad; CPU OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)";

const ANDROID_CHROME = `${ANDROID} ${CHROME} Mobile Safari/537.36`;
const SAMSUNG = `${ANDROID} SamsungBrowser/29.0 ${CHROME} Mobile Safari/537.36`;
const IPHONE_SAFARI = `${IPHONE} Version/18.5 Mobile/15E148 Safari/604.1`;
const MESSENGER_ANDROID = `${ANDROID_IN_APP} [FB_IAB/Orca-Android;FBAV/540.0.0.1;]`;
const MESSENGER_IPHONE = `${IPHONE} Mobile/15E148 [FBAN/MessengerForiOS;FBAV/540.0.0.1;FBDV/iPhone16,2]`;
const FACEBOOK_ANDROID = `${ANDROID_IN_APP} [FB_IAB/FB4A;FBAV/540.0.0.1;]`;
const FACEBOOK_IPHONE = `${IPHONE} Mobile/15E148 [FBAN/FBIOS;FBAV/540.0.0.1;FBDV/iPhone16,2]`;
const INSTAGRAM_ANDROID = `${ANDROID_IN_APP} Instagram 400.0.0.1 Android`;
const INSTAGRAM_IPHONE = `${IPHONE} Mobile/15E148 Instagram 400.0.0.1 (iPhone16,2; iOS 18_5)`;
const VIBER_ANDROID = `${ANDROID_IN_APP} Viber/25.0.0`;
const VIBER_IPHONE = `${IPHONE} Mobile/15E148 Viber/25.0.0`;

const offered = true;

describe("installWay", () => {
  it.each([
    ["Android Chrome with an offer", ANDROID_CHROME, offered, "android"],
    ["Android Chrome without an offer", ANDROID_CHROME, false, null],
    ["Samsung Internet with an offer", SAMSUNG, offered, "android"],
    ["Samsung Internet without an offer", SAMSUNG, false, null],
    ["Android Firefox", "Mozilla/5.0 (Android 15; Mobile; rv:145.0) Gecko/145.0 Firefox/145.0", false, null],

    ["iPhone Safari", IPHONE_SAFARI, false, "iphone"],
    ["iPhone Chrome", `${IPHONE} CriOS/143.0.7000.1 Mobile/15E148 Safari/604.1`, false, "iphone"],
    ["iPhone Firefox", `${IPHONE} FxiOS/145.0 Mobile/15E148 Safari/605.1.15`, false, null],
    ["iPhone Edge", `${IPHONE} Version/18.0 EdgiOS/143.0.0.0 Mobile/15E148 Safari/604.1`, false, null],
    ["the Google app on iPhone", `${IPHONE} GSA/380.0.1 Mobile/15E148 Safari/604.1`, false, null],
    ["DuckDuckGo on iPhone", `${IPHONE} Version/18.5 Mobile/15E148 DuckDuckGo/7 Safari/605.1.15`, false, null],
    ["a newer DuckDuckGo on iPhone", `${IPHONE} Version/18.5 Mobile/15E148 Safari/605.1.15 Ddg/18.5`, false, null],
    ["an app's browser we can't recognize on iPhone", `${IPHONE} Mobile/15E148`, false, null],

    ["Messenger on Android", MESSENGER_ANDROID, false, "chat"],
    ["Messenger on Android with an offer", MESSENGER_ANDROID, offered, "chat"],
    ["Facebook on Android", FACEBOOK_ANDROID, false, "chat"],
    ["Facebook on Android with an offer", FACEBOOK_ANDROID, offered, "chat"],
    ["Instagram on Android", INSTAGRAM_ANDROID, false, "chat"],
    ["Instagram on Android with an offer", INSTAGRAM_ANDROID, offered, "chat"],
    ["Viber on Android", VIBER_ANDROID, false, "chat"],
    ["Viber on Android with an offer", VIBER_ANDROID, offered, "chat"],
    ["Messenger on iPhone", MESSENGER_IPHONE, false, "chat"],
    ["Messenger on iPhone with an offer", MESSENGER_IPHONE, offered, "chat"],
    ["Facebook on iPhone", FACEBOOK_IPHONE, false, "chat"],
    ["Facebook on iPhone with an offer", FACEBOOK_IPHONE, offered, "chat"],
    ["Instagram on iPhone", INSTAGRAM_IPHONE, false, "chat"],
    ["Instagram on iPhone with an offer", INSTAGRAM_IPHONE, offered, "chat"],
    ["Viber on iPhone", VIBER_IPHONE, false, "chat"],
    ["Viber on iPhone with an offer", VIBER_IPHONE, offered, "chat"],

    ["Windows Chrome with an offer", `Mozilla/5.0 (Windows NT 10.0; Win64; x64) ${WEBKIT} ${CHROME} Safari/537.36`, offered, null],
    ["Mac Chrome with an offer", `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) ${WEBKIT} ${CHROME} Safari/537.36`, offered, null],
    ["iPad Safari", `${IPAD} Version/18.5 Mobile/15E148 Safari/604.1`, false, null],
    ["iPad Chrome", `${IPAD} CriOS/143.0.7000.1 Mobile/15E148 Safari/604.1`, false, null],
  ])("answers for %s", (_label, userAgent, hasOffer, way) => {
    expect(install().installWay({ userAgent, installed: false, offered: hasOffer })).toBe(way);
  });

  it.each([
    ["Android with an offer", ANDROID_CHROME, offered],
    ["iPhone", IPHONE_SAFARI, false],
    ["a chat app", MESSENGER_IPHONE, false],
  ])("has nothing to offer inside the installed app (%s)", (_label, userAgent, hasOffer) => {
    expect(install().installWay({ userAgent, installed: true, offered: hasOffer })).toBeNull();
  });
});

// The browser's side: the script from the page's head, the events Android sends, and the store
// the card and the menu read.
describe("the script in the head and the store", () => {
  function phone({ asApp = false } = {}) {
    const page = Object.assign(new EventTarget(), {
      matchMedia: (query: string) => ({ matches: asApp && query === "(display-mode: standalone)" }),
    });
    vi.stubGlobal("window", page);
    vi.stubGlobal("navigator", { userAgent: ANDROID_CHROME });
    new Function(install().INSTALL_SCRIPT)();
    return page;
  }

  const makeOffer = () => new Event("beforeinstallprompt", { cancelable: true });

  afterEach(() => vi.unstubAllGlobals());

  it("keeps Android's offer, holds back the browser's own bar, and drops the offer once installed", () => {
    const { currentInstallWay, subscribeInstall } = install();
    const page = phone();
    expect(currentInstallWay()).toBeNull();

    // What a listener reads at the moment it is told.
    const told: unknown[] = [];
    subscribeInstall(() => told.push(currentInstallWay()));

    const offer = makeOffer();
    page.dispatchEvent(offer);
    expect(offer.defaultPrevented).toBe(true);
    expect(told).toEqual(["android"]);

    page.dispatchEvent(new Event("appinstalled"));
    expect(told).toEqual(["android", null]);
  });

  it("has nothing to offer when the page runs as the installed app, even with an offer kept", () => {
    const { currentInstallWay } = install();
    const inBrowser = phone();
    inBrowser.dispatchEvent(makeOffer());
    expect(currentInstallWay()).toBe("android");

    const inApp = phone({ asApp: true });
    inApp.dispatchEvent(makeOffer());
    expect(currentInstallWay()).toBeNull();
  });
});
