import { isClearingStoredFiles } from "./lib/styleCheck";

// Registers src/service-worker.js (production builds only) and keeps an open app on the newest version.
//
// A start opens the stored copy of the installed version at once and the browser looks for a newer one meanwhile.
// When a newer version takes over during the start (before the person touches anything), the page reloads into
// it right away. A phone also keeps the app alive for days, so an open page can be an old version while the new
// service worker has already taken over: such a page reloads itself at a quiet moment, when the person comes back
// to it after a while away and no dialog is open. A lazy part of an old page that is gone from the
// server reloads it at once (lazyWithReload.js).
// REACT_APP_SERVICE_WORKER=off removes a registered worker instead (an emergency switch, no code change).

export const UPDATE_CHECK_GAP_MS = 30 * 60 * 1000;
export const RELOAD_AFTER_AWAY_MS = 60 * 1000;
// A new version that arrives this soon after the start, before any tap or key, reloads the page at once.
export const STARTUP_RELOAD_MS = 15 * 1000;
// The new version removes the old files a moment after taking over; until then the page does not look outdated.
const OUTDATED_CHECKS = 10;
const OUTDATED_CHECK_GAP_MS = 500;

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

// Decides whether a new version may replace the page during its start: nothing touched yet and no dialog open.
export function shouldReloadAtStart({ outdated, sinceStartMs, interacted, dialogOpen }) {
  return Boolean(outdated) && sinceStartMs < STARTUP_RELOAD_MS && !interacted && !dialogOpen;
}

// Asks a few times, because the old files disappear only once the new version has finished taking over.
export async function waitUntilOutdated({ check = isPageOutdated, tries = OUTDATED_CHECKS, gapMs = OUTDATED_CHECK_GAP_MS } = {}) {
  for (let attempt = 0; attempt < tries; attempt += 1) {
    if (await check()) return true;
    if (attempt < tries - 1) await new Promise(resolve => setTimeout(resolve, gapMs));
  }
  return false;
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
  const startedAt = Date.now();
  let interacted = false;
  const markInteracted = () => { interacted = true; };
  for (const type of ["pointerdown", "keydown"]) window.addEventListener(type, markInteracted, { capture: true, once: true });
  let startCheck = null;
  const reloadIfNewAtStart = () => {
    if (startCheck || interacted || Date.now() - startedAt >= STARTUP_RELOAD_MS) return;
    startCheck = waitUntilOutdated().then(outdated => {
      if (shouldReloadAtStart({ outdated, sinceStartMs: Date.now() - startedAt, interacted, dialogOpen: dialogOpen() })) {
        window.location.reload();
        return;
      }
      startCheck = null;
    });
  };
  window.addEventListener("load", async () => {
    if (isClearingStoredFiles()) return;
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
      if (hadController) {
        updated = true;
        reloadIfNewAtStart();
      }
      hadController = true;
    });
    // The stored copy just opened: look for a newer version now (browsers usually do this on their own as well).
    if (hadController) {
      registration.update().catch(() => {});
      // A newer version may already have taken over before this page finished loading.
      isPageOutdated().then(outdated => { if (outdated) { updated = true; reloadIfNewAtStart(); } });
    }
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
