/* eslint-disable no-restricted-globals */
// The app's service worker (CRA builds it with Workbox InjectManifest when this file exists).
//
// - The built files (hashed JS/CSS and index.html) are stored on install, so the app opens without a network,
//   e.g. in the faculty's basement. The plan itself is already kept in localStorage by the app.
// - Pages open at once from the stored copy of the installed version: a start never waits for the network, which
//   after a long break (a sleeping radio, a VPN reconnecting, battery saver) can take many seconds. Only when no
//   copy is stored yet (the very first visit) does the page come from the network.
// - Every start also makes the browser look for a newer version (it re-reads service-worker.js on each navigation).
//   A new version installs and takes over at once (phones keep the app alive for days, so "wait until every tab
//   closes" would never happen), and the page reloads into it: right away when it arrives during the start,
//   otherwise at the next quiet moment (src/serviceWorkerRegistration.js). The stored page always matches the
//   stored JS of the same version.
// - Phone notifications (Web Push) arrive here: reminders and the starosta's changes (api/_lib/pushNotifications.js).
import { clientsClaim } from "workbox-core";
import { ExpirationPlugin } from "workbox-expiration";
import { matchPrecache, precacheAndRoute, cleanupOutdatedCaches } from "workbox-precaching";
import { registerRoute } from "workbox-routing";
import { StaleWhileRevalidate } from "workbox-strategies";

// Addresses that are not pages of the app even when opened directly (an ICS link, a file).
const NOT_APP_PAGES = [/^\/api\//, /^\/supabase\//, /\/[^/?]+\.[^/]+$/];

self.addEventListener("install", () => self.skipWaiting());
clientsClaim();

// Registered before the precache route, so every app page (also /ustawienia etc.) gets the stored index.html.
registerRoute(
  ({ request, url }) => request.mode === "navigate"
    && url.origin === self.location.origin
    && !NOT_APP_PAGES.some(pattern => pattern.test(url.pathname)),
  async ({ request }) => {
    const stored = await matchPrecache("/index.html");
    if (stored) return stored;
    return fetch(request);
  },
);

precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();

// Icons and the manifest from public/ (not part of the build's list): shown from the store, refreshed behind.
registerRoute(
  ({ request, url }) => url.origin === self.location.origin
    && !url.pathname.startsWith("/api/")
    && (request.destination === "image" || request.destination === "manifest" || url.pathname === "/manifest.json"),
  new StaleWhileRevalidate({
    cacheName: "public-files",
    plugins: [new ExpirationPlugin({ maxEntries: 30, maxAgeSeconds: 30 * 24 * 60 * 60 })],
  }),
);

// A waiting version can be told to take over (normally it does so on its own at install).
self.addEventListener("message", event => {
  if (event.data?.type === "SKIP_WAITING") self.skipWaiting();
});

// ---------- notifications ----------
self.addEventListener("push", event => {
  let message = {};
  try { message = event.data ? event.data.json() : {}; } catch { message = { body: event.data?.text() }; }
  event.waitUntil(self.registration.showNotification(message.title || "Plan WIEiK", {
    body: message.body || "",
    tag: message.tag,
    renotify: Boolean(message.tag),
    icon: "/logo192.png",
    badge: "/logo192.png",
    lang: "pl",
    data: { url: message.url || "/" },
  }));
});

// A tap opens the app on the right page, reusing an open window.
self.addEventListener("notificationclick", event => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || "/", self.location.origin);
  if (target.origin !== self.location.origin) return;
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const open = windows.find(client => new URL(client.url).origin === self.location.origin);
    if (open) {
      await open.focus();
      if (new URL(open.url).pathname !== target.pathname) await open.navigate(target.href).catch(() => {});
      return;
    }
    await self.clients.openWindow(target.href);
  })());
});

// The browser renewed the subscription: move it on the server (the old endpoint vouches for the new one).
self.addEventListener("pushsubscriptionchange", event => {
  event.waitUntil((async () => {
    const old = event.oldSubscription;
    const config = await fetch("/api/plan-items/push-config").then(response => response.json()).catch(() => null);
    if (!old || !config?.public_key) return;
    const fresh = event.newSubscription || await self.registration.pushManager.subscribe({
      userVisibleOnly: true, applicationServerKey: config.public_key,
    });
    await fetch("/api/plan-items/push-unsubscribe", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ old_endpoint: old.endpoint, subscription: fresh.toJSON() }),
    });
  })().catch(() => {}));
});
