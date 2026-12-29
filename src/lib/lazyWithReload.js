import { lazy } from "react";

// React.lazy for parts loaded on demand (settings, assistant). After a deployment an old open page asks for
// files that the server no longer has: it then reloads once into the new version instead of showing an error.
const RELOAD_KEY = "wieikschedule.chunkReloadAt";
const RELOAD_GUARD_MS = 30 * 1000;

export function reloadOnceForChunk(error, { storage = window.sessionStorage, reload = () => window.location.reload(), now = Date.now() } = {}) {
  let last = 0;
  try { last = Number(storage.getItem(RELOAD_KEY)) || 0; } catch { /* no storage */ }
  // A second failure soon after a reload is real (e.g. offline before the files were stored): show it.
  if (now - last < RELOAD_GUARD_MS) return false;
  try { storage.setItem(RELOAD_KEY, String(now)); } catch { /* no storage */ }
  reload();
  return true;
}

export function lazyWithReload(load) {
  return lazy(() => load().catch(error => {
    if (reloadOnceForChunk(error)) return new Promise(() => {});
    throw error;
  }));
}
