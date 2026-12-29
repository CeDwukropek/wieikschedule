import { useEffect, useState } from "react";

const dayKey = date => `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;

// Today's date that moves to the next day at midnight and when the app comes back to the screen on another day.
// A phone keeps the page open for days; a date fixed at start showed stale upcoming entries and counts.
// The value changes only when the day does, so what depends on it is not recomputed more often.
export function useToday() {
  const [today, setToday] = useState(() => new Date());
  useEffect(() => {
    const check = () => setToday(previous => {
      const now = new Date();
      return dayKey(now) === dayKey(previous) ? previous : now;
    });
    const untilMidnight = () => {
      const now = new Date();
      return new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 5) - now;
    };
    let timer = setTimeout(function tick() { check(); timer = setTimeout(tick, untilMidnight()); }, untilMidnight());
    const onVisible = () => { if (document.visibilityState === "visible") check(); };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", check);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", check);
    };
  }, []);
  return today;
}
