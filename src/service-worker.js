/* eslint-disable no-restricted-globals */
// The app's service worker (CRA builds it with Workbox InjectManifest when this file exists).
//
// - The built files (hashed JS/CSS and index.html) are stored on install, so the app opens without a network,
//   e.g. in the faculty's basement. The plan itself is already kept in localStorage by the app.
// - Pages are network first: online, every start gets the newest index.html, so an old version can't get stuck
//   after a deployment. Only when the network fails or is too slow does the stored copy of this version open,
//   and that copy always matches the stored JS of the same version.
// - A new version takes over at once (phones keep the app alive for days, so "wait until every tab closes"
//   would never happen); the page reloads itself at a quiet moment (src/serviceWorkerRegistration.js).
// - Phone notifications (Web Push) arrive here: reminders and the starosta's changes (api/_lib/pushNotifications.js).
import { clientsClaim } from "workbox-core";
import { ExpirationPlugin } from "workbox-expiration";
import { matchPrecache, precacheAndRoute, cleanupOutdatedCaches } from "workbox-precaching";
import { registerRoute } from "workbox-routing";
import { StaleWhileRevalidate } from "workbox-strategies";

// After this long without an answer, a page opens from the stored copy (a weak signal is worse than none).
const NETWORK_TIMEOUT_MS = 3500;
// Addresses that are not pages of the app even when opened directly (an ICS link, a file).
const NOT_APP_PAGES = [/^\/api\//, /^\/supabase\//, /\/[^/?]+\.[^/]+$/];

self.addEventListener("install", () => self.skipWaiting());
clientsClaim();

async function fetchWithTimeout(request, ms) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    return await fetch(request, { signal: controller.signal, cache: "no-store" });
  } finally {
    clearTimeout(timer);
  }
}

// Registered before the precache route, so "/" and "/index.html" never come from the store while online.
registerRoute(
  ({ request, url }) => request.mode === "navigate"
    && url.origin === self.location.origin
    && !NOT_APP_PAGES.some(pattern => pattern.test(url.pathname)),
  async ({ request }) => {
    try {
      const response = await fetchWithTimeout(request, NETWORK_TIMEOUT_MS);
      if (response.ok || response.status < 500) return response;
      throw new Error(`HTTP ${response.status}`);
    } catch (error) {
      const stored = await matchPrecache("/index.html");
      if (stored) return stored;
      throw error;
    }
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
