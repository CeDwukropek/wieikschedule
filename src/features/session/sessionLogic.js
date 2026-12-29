import { isDayOff } from "../plan-items/planItemLogic";
import { daysBetween, plusDays } from "../today/todayLogic";
import { toIsoDate } from "../../utils/date";

export const EXAM_KINDS = ["egzamin", "poprawa"];
const PASS_KINDS = ["kolokwium", "sprawozdanie", "projekt", "wejsciowka", "inne"];
const byWhen = (a, b) => `${a.date} ${a.start_time || a.due_time || ""}`.localeCompare(`${b.date} ${b.start_time || b.due_time || ""}`);

// The session from one's exams: those ahead (and resits), the first exam's countdown and the span of the main exams.
// It counts as on from `lead` days before the first exam until the last one is over.
export function sessionOf(items = [], today, { lead = 14 } = {}) {
  const first = toIsoDate(today);
  const exams = items.filter(item => EXAM_KINDS.includes(item.kind) && item.date >= first).sort(byWhen);
  const main = exams.filter(item => item.kind === "egzamin");
  const next = main[0] || exams[0] || null;
  const days = next ? daysBetween(today, next.date) : null;
  return { exams, main, next, days, from: main[0]?.date || null, to: main[main.length - 1]?.date || null,
    // A resit alone (e.g. of a kolokwium during the semester) is no session.
    active: main.length > 0 && days <= lead };
}

// A class one has to pass before the session: subject and kind (no lectures), from one's plan.
export const passKey = (subject, type) => `${String(subject).trim()}|${String(type || "").trim()}`;
const isLecture = type => /wyk/i.test(String(type || ""));
export function classesToPass(events = []) {
  const seen = new Map();
  for (const ev of events) {
    if (!ev.title || ev.ghost || ev.planItem || isDayOff(ev) || isLecture(ev.type)) continue;
    const key = passKey(ev.title, ev.type);
    if (!seen.has(key)) seen.set(key, { key, subject: String(ev.title).trim(), type: String(ev.type || "").trim() });
  }
  return [...seen.values()].sort((a, b) => a.subject.localeCompare(b.subject, "pl") || a.type.localeCompare(b.type, "pl"));
}

// What still stands between a class and passing it: missed deadlines first, then the next term on the subject.
export function passStatus(entry, items = [], today) {
  const first = toIsoDate(today), recent = toIsoDate(plusDays(today, -60));
  const mine = items.filter(item => PASS_KINDS.includes(item.kind) && String(item.subject || "").trim() === entry.subject
    && item.my_state?.progress !== "done" && (!item.class_type || sameType(item.class_type, entry.type)));
  const overdue = mine.filter(item => item.timing === "due" && item.date < first && item.date >= recent).sort(byWhen);
  const next = mine.filter(item => item.date >= first).sort(byWhen)[0] || null;
  return { overdue, next };
}
const sameType = (a, b) => String(a).trim().toLowerCase().slice(0, 3) === String(b).trim().toLowerCase().slice(0, 3);
