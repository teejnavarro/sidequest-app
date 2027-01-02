// Keeps one public, empty page, /offline, and the files that page needs, so the installed app
// has something to show with no internet. Nothing else is ever put in a cache.

const params = new URL(self.location.href).searchParams;
const BUILD = params.get("v");
// The installed app adds app=1: only then are page loads touched. Without it, a phone keeps the
// browser's own no-internet page.
const APP = params.get("app") === "1";
const CACHE = `sidequest-${BUILD}`;
const PAGE = "/offline";
const LIMIT = 8000;
// Also matches the names inside escaped script text, where a backslash ends them.
const FILES = /(?:\/_next\/)?static\/(?:chunks|media)\/[^"'\\\s<>]+/g;

async function get(url, init) {
  const response = await fetch(url, init);
  if (!response.ok || response.redirected) throw new Error(`${url} answered ${response.status}`);
  return response;
}

// Everything is fetched before anything is stored, so one failure keeps the old version whole.
async function keep() {
  try {
    const page = await get(PAGE, { cache: "reload" });
    const html = await page.clone().text();
    const named = new Set(
      (html.match(FILES) ?? []).map((name) => (name.startsWith("/_next/") ? name : `/_next/${name}`)),
    );
    const files = new Map([[PAGE, page]]);
    for (const name of named) {
      const url = new URL(name, self.location.origin);
      const file = await get(url.href);
      files.set(url.href, file);
      if (!url.pathname.endsWith(".css")) continue;
      // The stylesheet names its fonts from where it is itself.
      for (const [, ref] of (await file.clone().text()).matchAll(/url\(\s*["']?([^"')]+)/g)) {
        if (ref.startsWith("data:") || ref.startsWith("#")) continue;
        const font = new URL(ref, url);
        if (font.origin === self.location.origin) named.add(font.pathname + font.search);
      }
    }
    const cache = await caches.open(CACHE);
    await Promise.all([...files].map(([url, response]) => cache.put(url, response)));
    await self.skipWaiting();
  } catch (error) {
    const active = self.registration.active?.scriptURL;
    if (!active || new URL(active).searchParams.get("v") !== BUILD) await caches.delete(CACHE);
    throw error;
  }
}

self.addEventListener("install", (event) => event.waitUntil(keep()));

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) =>
        Promise.all(names.filter((name) => name.startsWith("sidequest-") && name !== CACHE).map((name) => caches.delete(name))),
      )
      .then(() => self.clients.claim()),
  );
});

const kept = (request) => caches.match(request, { cacheName: CACHE, ignoreVary: true });

// Sidequest's answer, whatever it is. The kept page only when there is none.
async function load(request) {
  const network = fetch(request);
  let timer;
  const slow = new Promise((resolve) => {
    timer = setTimeout(resolve, LIMIT, null);
  });
  const first = await Promise.race([network.catch(() => null), slow]);
  clearTimeout(timer);
  return first ?? (await kept(PAGE)) ?? network;
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(kept(request).then((file) => file ?? fetch(request)));
  } else if (APP && request.mode === "navigate" && !url.pathname.startsWith("/api/")) {
    event.respondWith(load(request));
  }
});

// Notifications. A message is { title, line, url }. One notification is shown for every message,
// also an unreadable one: a browser takes the permission from a site that gets one and shows none.
const HOME = "/trips";

self.addEventListener("push", (event) => {
  let message;
  try {
    message = event.data.json();
  } catch {
    // Shown without words below.
  }
  const { title, line, url } = message ?? {};
  event.waitUntil(
    self.registration.showNotification(title || "Sidequest", {
      body: line || "",
      icon: "/icons/icon-192.png",
      badge: "/icons/badge-96.png",
      data: { url },
    }),
  );
});

// Only addresses on this site are opened.
function pageToOpen(url) {
  try {
    const target = new URL(url || HOME, self.location.origin);
    if (target.origin === self.location.origin) return target.href;
  } catch {
    // Not an address.
  }
  return new URL(HOME, self.location.origin).href;
}

// A window already on the page is focused. Otherwise a new one opens, so a half-typed form in an
// open window is never lost.
async function showPage(url) {
  const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  const there = windows.find((client) => client.url === url);
  await (there ? there.focus() : self.clients.openWindow(url));
}

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(showPage(pageToOpen(event.notification.data?.url)));
});
