import { useEffect, useState } from "react";

const IDLE_FALLBACK_MS = 2000;

// True once the page has been idle after loading, or at once when `needed` turns true; then it stays true.
// For parts of the screen kept in their own file (React.lazy): they download in the background after the plan has
// shown, so opening them later is instant, and they never delay the first view.
export function useLoadWhenIdle(needed) {
  const [loaded, setLoaded] = useState(Boolean(needed));
  useEffect(() => { if (needed) setLoaded(true); }, [needed]);
  useEffect(() => {
    if (loaded) return undefined;
    const done = () => setLoaded(true);
    if (typeof window.requestIdleCallback === "function") {
      const id = window.requestIdleCallback(done, { timeout: IDLE_FALLBACK_MS * 2 });
      return () => window.cancelIdleCallback?.(id);
    }
    const timer = setTimeout(done, IDLE_FALLBACK_MS);
    return () => clearTimeout(timer);
  }, [loaded]);
  return loaded;
}
