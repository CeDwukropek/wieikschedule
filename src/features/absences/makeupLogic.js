import { mergeEvents } from "../schedule/logic/mergeEvents";
import { overlaps } from "../my-plan/planEditing";
import { getWeekStart, toIsoDate } from "../../utils/date";

const DAY = 24 * 60 * 60 * 1000;
const norm = value => String(value || "").trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
// Plans spell kinds of classes differently ("Lab. komp.", "laboratorium"); a makeup must be the same kind.
export function classKind(type) {
  const value = norm(type);
  if (value.includes("wyk")) return "wyklad";
  if (value.includes("lab")) return "lab";
  if (value.includes("cw")) return "cw";
  if (value.includes("proj")) return "projekt";
  if (value.includes("lekt")) return "lektorat";
  return value;
}
const isLecture = ev => classKind(ev.type) === "wyklad";
const isDayOff = ev => norm(ev.status) === "wolne";
const plus = (date, days) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);

// Classes of other groups (same subject and kind) within `days` after the missed one. A slot that clashes with one's
// own lab or exercise class is left out; one that clashes only with a lecture is kept and marked "lecture".
// eventOptions: the plan's mergeEvents options (one's groups); addedEvents: one's added classes.
export function makeupSlots({ missed, date, eventOptions, addedEvents = [], days = 14 }) {
  const first = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const last = plus(first, days);
  const subject = norm(missed.title), kind = classKind(missed.type);
  const slots = [];
  for (let weekStart = getWeekStart(first); weekStart <= last; weekStart = plus(weekStart, 7)) {
    const own = mergeEvents({ ...eventOptions, hideLectures: false, weekStart, addedEvents });
    const ownIds = new Set(own.map(ev => String(ev.event_id || "")).filter(Boolean));
    const all = mergeEvents({ ...eventOptions, showAll: true, hideLectures: false, weekStart, addedEvents: [] });
    for (const ev of all) {
      const on = plus(weekStart, ev.day);
      if (on < first || on > last || isDayOff(ev) || !ev.event_id) continue;
      if (norm(ev.title) !== subject || classKind(ev.type) !== kind || ownIds.has(String(ev.event_id))) continue;
      if (on.getTime() === first.getTime() && ev.start <= missed.start) continue;
      const clashes = own.filter(other => other.day === ev.day && !isDayOff(other) && overlaps(other, ev));
      if (clashes.some(other => !isLecture(other))) continue;
      slots.push({ ev, date: on, weekStart, iso: toIsoDate(on), clash: clashes.length ? "lecture" : "none",
        clashWith: clashes.map(other => other.title).filter(Boolean) });
    }
  }
  return slots.sort((a, b) => a.date - b.date || a.ev.start.localeCompare(b.ev.start));
}

export const daysBetween = (a, b) => Math.round((b - a) / DAY);
