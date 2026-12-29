import { useEffect, useState } from "react";

// Whether a CSS media query matches now; follows changes (rotation, resizing). False where matchMedia is missing.
export function useMediaQuery(query) {
  const read = () => Boolean(window.matchMedia?.(query).matches);
  const [matches, setMatches] = useState(read);
  useEffect(() => {
    const list = window.matchMedia?.(query);
    if (!list) return undefined;
    const update = () => setMatches(list.matches);
    update();
    list.addEventListener?.("change", update);
    return () => list.removeEventListener?.("change", update);
  }, [query]);
  return matches;
}
