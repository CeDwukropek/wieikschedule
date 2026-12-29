import { isDayOff } from "../plan-items/planItemLogic";
import { timeToMinutes } from "../../utils/time";
import { toIsoDate as isoDate } from "../../utils/date";

const MINUTE = 60000;
export const plusDays = (date, days) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
export const dayIndexOf = date => (date.getDay() + 6) % 7;
export const minutesOf = date => date.getHours() * 60 + date.getMinutes();

// One's own classes of a day (from the events of its week): no cancelled ones, days off or entries, by start time.
export function classesOn(events = [], day) {
  return events.filter(ev => ev.day === day && !ev.ghost && !ev.planItem && !isDayOff(ev) && ev.start && ev.end)
    .sort((a, b) => a.start.localeCompare(b.start) || String(a.title).localeCompare(String(b.title), "pl"));
}

// Where the day stands at a minute: classes over, the one going on, the next one and those after it.
export function dayState(classes, now) {
  const done = [], later = [];
  let current = null;
  for (const ev of classes) {
    if (timeToMinutes(ev.end) <= now) done.push(ev);
    else if (timeToMinutes(ev.start) <= now && !current) current = ev;
    else later.push(ev);
  }
  return { done, current, next: later[0] || null, later, over: classes.length > 0 && done.length === classes.length };
}

// Breaks of an hour or more between classes ("okienko"), for the free rooms nearby.
export function breaks(classes, min = 60) {
  const result = [];
  let end = null;
  for (const ev of classes) {
    const start = timeToMinutes(ev.start);
    if (end !== null && start - end >= min) result.push({ after: ev, from: end, to: start, minutes: start - end });
    end = Math.max(end ?? 0, timeToMinutes(ev.end));
  }
  return result;
}

// "25 min", "1 h 5 min", "3 h"
export function duration(minutes) {
  const value = Math.max(0, Math.round(minutes));
  if (value < 60) return `${value} min`;
  const hours = Math.floor(value / 60), rest = value % 60;
  return rest ? `${hours} h ${rest} min` : `${hours} h`;
}

// The first day after today (up to two weeks) with classes, from days that each carry their date and classes.
export function nextClassDay(days, today) {
  const first = plusDays(today, 1).getTime();
  return days.find(entry => entry.date.getTime() >= first && entry.classes.length) || null;
}

export const SESSION_KINDS = ["egzamin", "poprawa"];
// Exams ahead (and resits), soonest first; the session is "near" when the first exam is within the given days.
export function sessionExams(items = [], today, { near = 21 } = {}) {
  const first = isoDate(today);
  const exams = items.filter(item => SESSION_KINDS.includes(item.kind) && item.date >= first)
    .sort((a, b) => `${a.date} ${a.start_time || ""}`.localeCompare(`${b.date} ${b.start_time || ""}`));
  const days = exams.length ? daysBetween(today, exams[0].date) : null;
  return { exams, days, near: days !== null && days <= near, main: exams.filter(item => item.kind === "egzamin") };
}

export function daysBetween(today, iso) {
  return Math.round((new Date(`${iso}T12:00:00`) - new Date(`${isoDate(today)}T12:00:00`)) / (1440 * MINUTE));
}

// Polish counts: 1 egzamin, 2–4 egzaminy, 5+ egzaminów (12–14 too); "zajęcia" has no singular (1 zajęcia, 5 zajęć).
const few = count => count % 10 >= 2 && count % 10 <= 4 && (count % 100 < 12 || count % 100 > 14);
export const classesLabel = count => `${count} ${count === 1 || few(count) ? "zajęcia" : "zajęć"}`;
export const examsLabel = count => `${count} ${count === 1 ? "egzamin" : few(count) ? "egzaminy" : "egzaminów"}`;
