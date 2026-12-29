import { useEffect, useRef } from "react";

const reduced = () => Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
const play = (node, frames, options) => {
  if (!node || typeof node.animate !== "function" || reduced()) return;
  node.animate(frames, { easing: "cubic-bezier(.22,.8,.24,1)", ...options });
};

// Short, compositor-only animations (opacity + transform, under 220 ms) that never delay what is shown:
// a page fades in when a tab changes, and the plan slides in from the side the week or day came from.
export function usePageTransition(ref, page) {
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    play(ref.current, [{ opacity: 0, transform: "translateY(6px)" }, { opacity: 1, transform: "none" }], { duration: 180 });
  }, [ref, page]);
}

// `group` (week / day / another plan) changing means a different view, not a step: no slide then.
export function useSlideOnChange(ref, position, group) {
  const last = useRef({ position, group });
  useEffect(() => {
    const { position: previous, group: previousGroup } = last.current;
    last.current = { position, group };
    if (previousGroup !== group || previous == null || position == null || previous === position) return;
    const from = position > previous ? 28 : -28;
    play(ref.current, [{ opacity: 0.35, transform: `translateX(${from}px)` }, { opacity: 1, transform: "none" }], { duration: 200 });
  }, [ref, position, group]);
}
