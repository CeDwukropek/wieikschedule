// Older versions kept added classes per week under wieikschedule.<account>.added-events.*. Nothing read them and
// sign-out did not clear them, so a shared device kept another person's makeups: remove what is left.
const LEGACY = /^wieikschedule\.[^.]+\.added-events\./;

export function purgeLegacyMyPlanCache() {
  try {
    for (let index = localStorage.length - 1; index >= 0; index -= 1) {
      const key = localStorage.key(index);
      if (key && LEGACY.test(key)) localStorage.removeItem(key);
    }
  } catch { /* storage unavailable */ }
}
