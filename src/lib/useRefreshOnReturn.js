import { useEffect, useRef } from 'react';

// Data that others change (a starosta's changes for the group, entries, one's own plan from another device)
// is loaded again when the app comes back to the screen, and now and then while it stays open. A phone keeps
// the page (or the installed app) alive in the background for days, so a reload never happens on its own.
export const RETURN_REFRESH_MIN_GAP_MS = 30 * 1000;
export const OPEN_REFRESH_INTERVAL_MS = 5 * 60 * 1000;

export function useRefreshOnReturn(refresh, { enabled = true } = {}) {
  const latest = useRef(refresh);
  latest.current = refresh;
  useEffect(() => {
    if (!enabled) return undefined;
    let lastAt = Date.now();
    const run = (force = false) => {
      if (document.visibilityState === 'hidden') return;
      if (!force && Date.now() - lastAt < RETURN_REFRESH_MIN_GAP_MS) return;
      lastAt = Date.now();
      latest.current?.();
    };
    const onVisible = () => run();
    // A page restored from the back-forward cache keeps its old state.
    const onPageShow = event => { if (event.persisted) run(true); };
    const intervalId = window.setInterval(() => run(true), OPEN_REFRESH_INTERVAL_MS);
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    window.addEventListener('pageshow', onPageShow);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
      window.removeEventListener('pageshow', onPageShow);
    };
  }, [enabled]);
}
