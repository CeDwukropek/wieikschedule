import { useEffect, useRef } from "react";

const DISTANCE = 56, LOCK = 12, HOLD_MS = 350;
// Swiping the plan sideways on a touch screen goes to the previous or next week (or day). The plan follows the finger
// a little; vertical scrolling and a long press (choosing a free time) are left alone.
export function useSwipeNavigation({ enabled = true, onPrev, onNext, canPrev = true, canNext = true }) {
  const ref = useRef(null);
  const latest = useRef({});
  latest.current = { onPrev, onNext, canPrev, canNext };
  useEffect(() => {
    const node = ref.current;
    if (!node || !enabled) return undefined;
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    let start = null;
    const reset = animate => {
      node.style.transition = animate && !reduced ? "transform 180ms ease, opacity 180ms ease" : "";
      node.style.transform = ""; node.style.opacity = "";
    };
    const onStart = event => {
      if (event.touches.length !== 1) { start = null; return; }
      const touch = event.touches[0];
      start = { x: touch.clientX, y: touch.clientY, at: Date.now(), mode: null };
    };
    const onMove = event => {
      if (!start) return;
      if (event.touches.length !== 1) { start = null; reset(true); return; }
      const touch = event.touches[0], dx = touch.clientX - start.x, dy = touch.clientY - start.y;
      if (!start.mode) {
        if (Math.abs(dx) < LOCK && Math.abs(dy) < LOCK) return;
        // A finger held still first is a long press (choosing a free time), not a swipe.
        start.mode = Math.abs(dx) > Math.abs(dy) * 1.5 && Date.now() - start.at < HOLD_MS ? "swipe" : "other";
      }
      if (start.mode !== "swipe") return;
      if (event.cancelable) event.preventDefault();
      const { canPrev: prev, canNext: next } = latest.current;
      const allowed = dx > 0 ? prev : next;
      const shift = allowed ? dx * 0.35 : dx * 0.08;
      if (!reduced) { node.style.transition = ""; node.style.transform = `translateX(${shift}px)`; node.style.opacity = String(1 - Math.min(Math.abs(shift) / 400, 0.3)); }
      start.dx = dx;
    };
    const onEnd = () => {
      if (!start) return;
      const { mode, dx = 0 } = start;
      start = null;
      reset(true);
      if (mode !== "swipe" || Math.abs(dx) < DISTANCE) return;
      const { onPrev: prev, onNext: next, canPrev: hasPrev, canNext: hasNext } = latest.current;
      if (dx > 0 && hasPrev) prev?.();
      if (dx < 0 && hasNext) next?.();
    };
    node.addEventListener("touchstart", onStart, { passive: true });
    node.addEventListener("touchmove", onMove, { passive: false });
    node.addEventListener("touchend", onEnd, { passive: true });
    node.addEventListener("touchcancel", onEnd, { passive: true });
    return () => {
      node.removeEventListener("touchstart", onStart);
      node.removeEventListener("touchmove", onMove);
      node.removeEventListener("touchend", onEnd);
      node.removeEventListener("touchcancel", onEnd);
      reset(false);
    };
  }, [enabled]);
  return ref;
}
