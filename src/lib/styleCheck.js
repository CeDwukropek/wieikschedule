// The app's look comes from one stylesheet (static/css/main.*.css). A phone can keep a broken copy of it: in the
// service worker's store or in the browser's own cache, where files under /static/ count as never changing, so a
// reload brings the same broken copy back. The page then works without any styles. This check notices that,
// loads the stylesheet again past every stored copy at once, and clears the stored files so the next start
// installs a fresh set.

const HEAL_KEY = "wieikschedule.styleHealAt";
const HEAL_GUARD_MS = 60 * 1000;
let clearing = false;

// While the stored files are being cleared, this page must not register the worker again: it would store the
// files at once, possibly before the browser's cache holds the fresh stylesheet. The next start registers it.
export const isClearingStoredFiles = () => clearing;

export function mainStylesheet(doc = document) {
  return doc.querySelector('link[rel="stylesheet"][href*="/static/css/main."]');
}

// True when the stylesheet failed (no sheet at all) or came back empty.
export function isStylesheetBroken(link) {
  if (!link) return false;
  const sheet = link.sheet;
  if (!sheet) return true;
  try {
    return sheet.cssRules.length === 0;
  } catch {
    // Unreadable rules (another origin) are not a sign of a broken file.
    return false;
  }
}

// The stored copies are the problem, not the server: remove the service worker and its files, and replace the
// browser's cached copy of the stylesheet. The next start registers the worker again and stores a fresh set.
export async function clearStoredFiles(href, { win = window } = {}) {
  const tasks = [];
  if (href && win.fetch) tasks.push(win.fetch(href, { cache: "reload" }).catch(() => {}));
  if (win.caches) {
    tasks.push(win.caches.keys().then(keys => Promise.all(keys.map(key => win.caches.delete(key)))).catch(() => {}));
  }
  if (win.navigator?.serviceWorker) {
    tasks.push(win.navigator.serviceWorker.getRegistrations()
      .then(registrations => Promise.all(registrations.map(registration => registration.unregister())))
      .catch(() => {}));
  }
  await Promise.all(tasks);
}

// Adds a copy of the stylesheet with a fresh address, which neither the worker's store nor the cache holds.
export function loadFreshStylesheet(link, { doc = document, now = Date.now() } = {}) {
  const fresh = doc.createElement("link");
  fresh.rel = "stylesheet";
  const url = new URL(link.href, doc.baseURI);
  url.searchParams.set("fresh", String(now));
  fresh.href = url.href;
  link.after(fresh);
  return fresh;
}

export function healIfUnstyled({ doc = document, win = window, storage = window.sessionStorage, now = Date.now() } = {}) {
  const link = mainStylesheet(doc);
  if (!isStylesheetBroken(link)) return false;
  console.warn("[style] The stylesheet did not load; loading it again and clearing stored files");
  loadFreshStylesheet(link, { doc, now });
  let last = 0;
  try { last = Number(storage.getItem(HEAL_KEY)) || 0; } catch { /* no storage */ }
  // Clearing once is enough; a repeat soon after means the network itself fails (offline), not the stored files.
  if (now - last >= HEAL_GUARD_MS) {
    try { storage.setItem(HEAL_KEY, String(now)); } catch { /* no storage */ }
    clearing = true;
    clearStoredFiles(link.href, { win });
  }
  return true;
}

// Deferred scripts run after the stylesheet has loaded or failed, so the first check is reliable; the second one
// covers a stylesheet still on its way when the script ran.
export function checkStylesOnStart() {
  if (healIfUnstyled()) return;
  window.addEventListener("load", () => healIfUnstyled(), { once: true });
}
