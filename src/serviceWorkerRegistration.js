// Registers src/service-worker.js (production builds only) and keeps an open app on the newest version.
//
// A phone keeps the app alive for days, so after a deployment the open page can be an old version while the
// new service worker has already taken over. Such a page reloads itself at a quiet moment: when the person
// comes back to it after a while away and no dialog is open. A lazy part of an old page that is gone from the
// server reloads it at once (lazyWithReload.js).
// REACT_APP_SERVICE_WORKER=off removes a registered worker instead (an emergency switch, no code change).

export const UPDATE_CHECK_GAP_MS = 30 * 60 * 1000;
export const RELOAD_AFTER_AWAY_MS = 60 * 1000;

const SW_URL = `${process.env.PUBLIC_URL || ""}/service-worker.js`;

// The main script of this page; a version's stored files include it, so its absence means a newer version.
function mainScriptUrl() {
  const script = document.querySelector('script[src*="/static/js/main."]');
  return script ? script.src : null;
}

export async function isPageOutdated({ cacheStorage = window.caches, scriptUrl = mainScriptUrl() } = {}) {
  if (!cacheStorage || !scriptUrl) return false;
  try {
    return !(await cacheStorage.match(scriptUrl));
  } catch {
    return false;
  }
}

// Decides when an outdated page reloads: after being away long enough, and never over an open dialog or form.
export function shouldReloadOnReturn({ outdated, awayMs, dialogOpen }) {
  return Boolean(outdated) && awayMs >= RELOAD_AFTER_AWAY_MS && !dialogOpen;
}

// An open <dialog> or another visible modal (closed <dialog> sheets stay in the page).
const dialogOpen = () => [...document.querySelectorAll('dialog, [role="dialog"], [aria-modal="true"]')]
  .some(element => (element.tagName === "DIALOG" ? element.open : element.getClientRects().length > 0));

export function register() {
  if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
  if (process.env.REACT_APP_SERVICE_WORKER === "off") {
    unregister();
    return;
  }
  window.addEventListener("load", async () => {
    let registration;
    try {
      registration = await navigator.serviceWorker.register(SW_URL);
    } catch (error) {
      console.warn("[offline] Service worker registration failed", error);
      return;
    }
    let updated = false;
    let hiddenAt = document.visibilityState === "hidden" ? Date.now() : null;
    let lastCheck = Date.now();
    // The first worker taking control of a fresh page is not an update.
    let hadController = Boolean(navigator.serviceWorker.controller);
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (hadController) updated = true;
      hadController = true;
    });
    document.addEventListener("visibilitychange", async () => {
      if (document.visibilityState === "hidden") {
        hiddenAt = Date.now();
        return;
      }
      const awayMs = hiddenAt ? Date.now() - hiddenAt : 0;
      hiddenAt = null;
      // Checked now, not at the takeover: the new version removes the old files only once it has finished starting.
      const outdated = updated && await isPageOutdated();
      if (shouldReloadOnReturn({ outdated, awayMs, dialogOpen: dialogOpen() })) {
        window.location.reload();
        return;
      }
      // The browser looks for a new version only on navigations, which a page kept open never makes.
      if (Date.now() - lastCheck >= UPDATE_CHECK_GAP_MS) {
        lastCheck = Date.now();
        registration.update().catch(() => {});
      }
    });
  });
}

export function unregister() {
  if (!("serviceWorker" in navigator)) return;
  navigator.serviceWorker.getRegistrations()
    .then(registrations => Promise.all(registrations.map(registration => registration.unregister())))
    .catch(() => {});
}
