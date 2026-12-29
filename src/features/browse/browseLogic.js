import { splitTeacherDisplay } from "../schedule/logic/teacherDisplay";
import { normalizeTimetable } from "../schedule/data/normalizeTimetable";
import { timeToMinutes } from "../../utils/time";

// What is browsed instead of one's own plan: an instructor's, a room's or a subject's plan, or rooms free at a time.
export const BROWSE_MODES = {
  mine: "Mój plan",
  teacher: "Prowadzący",
  room: "Sala",
  subject: "Przedmiot",
  free: "Wolne sale",
};

// Spellings of one room differ between plans ("H / C" and "H/C", "19_" and "19", "wa2" and "WA2").
export const cleanRoom = room => String(room || "").trim().replace(/\s*\/\s*/g, "/").replace(/_+$/, "").replace(/\s+/g, " ");
export const roomKey = room => cleanRoom(room).toUpperCase();
// A room one can sit in has a number; trainings and plan names ("Szkolenie biblioteczne", "BHP") do not.
// One subject is spelled with different spacing or case in some plans.
export const subjectKey = subject => String(subject || "").trim().replace(/\s+/g, " ").toLowerCase();
export const isRoom = label => /\d/.test(label) && label.length <= 16 && !label.includes("_");

const fold = value => String(value || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/ł/g, "l");

// Instructors, rooms and subjects of all plans, each with its most common spelling, alphabetically.
// A subject also lists the plans it is taught in, so the search can keep to one plan.
export function buildDirectory(rows) {
  const teachers = new Map(), rooms = new Map(), subjects = new Map();
  let weight = 1;
  const count = (map, key, label, plan) => {
    const entry = map.get(key) || { key, spellings: new Map(), count: 0, plans: new Set() };
    entry.count += weight;
    if (plan) entry.plans.add(plan);
    entry.spellings.set(label, (entry.spellings.get(label) || 0) + weight);
    map.set(key, entry);
  };
  // A row is one class, or (from the event_directory view) a distinct combination with its count n.
  for (const row of rows) {
    weight = Number(row.n) > 0 ? Number(row.n) : 1;
    for (const teacher of splitTeacherDisplay(row.instructor)) count(teachers, teacher, teacher);
    const room = cleanRoom(row.room);
    if (room) count(rooms, room.toUpperCase(), room);
    const subject = String(row.subject || "").trim().replace(/\s+/g, " ");
    if (subject) count(subjects, subjectKey(subject), subject, row.faculty);
  }
  const list = (map, withPlans) => [...map.values()].map(({ key, spellings, count: n, plans }) => ({
    key, label: [...spellings].sort((a, b) => b[1] - a[1])[0][0], count: n, ...(withPlans ? { plans: [...plans].sort() } : {}),
  })).sort((a, b) => a.label.localeCompare(b.label, "pl", { numeric: true }));
  return { teachers: list(teachers), rooms: list(rooms), subjects: list(subjects, true) };
}

// Entries whose label contains every word of the query (letters without diacritics, any case).
export function searchDirectory(list, query, limit = 8) {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  return list.filter(entry => words.every(word => fold(entry.label).includes(word))).slice(0, limit);
}

// Kinds of classes a subject's plan can be narrowed to. Plans spell them differently
// ("laboratoria", "Lab. Komp.", "wykład", "Wykład"), so each spelling falls into one kind.
const KINDS = [
  { key: "wyklad", label: "Wykład", test: /wyk/ },
  { key: "cwiczenia", label: "Ćwiczenia", test: /cw/ },
  { key: "laboratoria", label: "Laboratoria", test: /lab/ },
  { key: "projekt", label: "Projekt", test: /proj/ },
  { key: "lektorat", label: "Lektorat", test: /lekt/ },
];
const foldText = text => String(text || "").trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/ł/g, "l");
export function classKind(type) {
  const folded = foldText(type);
  const known = KINDS.find(kind => kind.test.test(folded));
  if (known) return { key: known.key, label: known.label };
  if (!folded) return { key: "inne", label: "Inne" };
  const label = String(type).trim();
  return { key: folded.replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "inne", label: label.charAt(0).toUpperCase() + label.slice(1) };
}
const kindOrder = key => { const index = KINDS.findIndex(kind => kind.key === key); return index < 0 ? KINDS.length : index; };
const sharedKinds = shared => (shared.types.size ? [...shared.types] : [""]).map(type => classKind(type).key);

const isDayOff = row => String(row.status || "").trim().toLowerCase() === "wolne";

// A subject is browsed in one plan (browse.plan) or, without one, in all plans.
export function matchesBrowse(row, { mode, key, plan }) {
  if (isDayOff(row)) return false;
  if (mode === "teacher") return splitTeacherDisplay(row.instructor).includes(key);
  if (mode === "room") return roomKey(row.room) === key;
  if (mode === "subject") return subjectKey(row.subject) === key && (!plan || row.faculty === plan);
  return false;
}

// One class held for several groups or plans at once is one row per group in the data (some plans also list
// one meeting as a lecture, a lab and a project); the same instructor, room, subject and time is one class here.
export function sharedClasses(rows) {
  const classes = new Map();
  for (const row of rows) {
    const key = [row.date, row.start_time, row.duration_min, row.subject, roomKey(row.room), row.instructor].join("|");
    const shared = classes.get(key) || { row, audience: new Map(), types: new Set() };
    if (row.type) shared.types.add(row.type);
    const groups = shared.audience.get(row.faculty) || new Set();
    String(row.group || "").split(/\s*\/\s*/).filter(group => group && group !== "W").forEach(group => groups.add(group));
    shared.audience.set(row.faculty, groups);
    classes.set(key, shared);
  }
  return [...classes.values()];
}

// Classes of the browsed instructor, room or subject as calendar events, each with the plans and groups it is for.
// The tile shows what the person cannot tell from the browsed plan itself (the room, the instructor, the plans and groups).
// A subject's plan can be narrowed to some kinds of classes (browse.kinds); a class held as several kinds at once
// stays when any of them is chosen. kinds lists the kinds of the week with their counts, chosen ones always included.
export function browseTimetable(rows, browse) {
  const all = sharedClasses(rows.filter(row => matchesBrowse(row, browse)));
  const chosen = browse.mode === "subject" ? browse.kinds || [] : [];
  const counts = new Map(chosen.map(key => [key, { ...classKind(key), key, count: 0 }]));
  for (const shared of all) for (const type of shared.types.size ? shared.types : [""]) {
    const kind = classKind(type);
    const entry = counts.get(kind.key) || { ...kind, count: 0 };
    if (entry.count === 0 && !KINDS.some(known => known.key === kind.key)) entry.label = kind.label;
    entry.count += 1;
    counts.set(kind.key, entry);
  }
  const kinds = [...counts.values()].sort((a, b) => kindOrder(a.key) - kindOrder(b.key) || a.label.localeCompare(b.label, "pl"));
  const classes = chosen.length ? all.filter(shared => sharedKinds(shared).some(key => chosen.includes(key))) : all;
  const byId = new Map(classes.map(shared => [String(shared.row.id), shared]));
  const table = normalizeTimetable("browse", classes.map(({ row, audience }) =>
    ({ ...row, group: [...new Set([...audience.values()].flatMap(groups => [...groups]))].join("/") })));
  const capital = text => text.charAt(0).toUpperCase() + text.slice(1);
  const schedule = table.schedule.map(ev => {
    const shared = byId.get(String(ev.event_id));
    const audience = [...(shared?.audience || new Map())];
    const type = shared?.types.size > 1 ? [...shared.types].map(capital).join(" + ") : ev.type;
    const plan = audience.map(([faculty]) => faculty).join(", ");
    const who = audience.map(([faculty, groups]) => [faculty, [...groups].join(", ")].filter(Boolean).join(" ")).join("; ");
    const where = browse.mode === "teacher" ? [ev.room] : browse.mode === "subject" ? [ev.room, shared?.row.instructor] : [];
    return { ...ev, type, plan, note: [...where, who].filter(Boolean).join(" · ") };
  });
  return { schedule, subjects: table.subjects, kinds };
}

const hm = minutes => `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
export const minutesLabel = hm;

// Rooms on a day: for each, the free windows between from and to (minutes), and its state at a minute.
// Rooms with no class that day are free all day. Busy rooms say when they are free next. A break shorter than
// half an hour between two classes is not a free room.
// keyOf maps a room's key to the catalog's (aliases of one room).
export function freeRooms(rows, rooms, date, minute, { from = 7 * 60, to = 22 * 60, shortest = 30, keyOf = key => key } = {}) {
  const busy = new Map();
  for (const row of rows) {
    if (row.date !== date || String(row.status || "aktywne") === "wolne") continue;
    const label = cleanRoom(row.room);
    if (!label) continue;
    const start = timeToMinutes(String(row.start_time).slice(0, 5));
    const key = keyOf(label.toUpperCase());
    const list = busy.get(key) || [];
    list.push([start, start + (Number(row.duration_min) || 90)]);
    busy.set(key, list);
  }
  return rooms.filter(room => isRoom(room.label)).map(room => {
    const taken = (busy.get(room.key) || []).sort((a, b) => a[0] - b[0]);
    const windows = [];
    let cursor = from;
    for (const [start, end] of taken) {
      if (start - cursor >= shortest) windows.push([cursor, Math.min(start, to)]);
      cursor = Math.max(cursor, end);
    }
    if (to - cursor >= shortest) windows.push([cursor, to]);
    const now = windows.find(([start, end]) => start <= minute && minute < end) || null;
    const next = now ? null : windows.find(([start]) => start > minute) || null;
    const busyUntil = now ? null : (taken.find(([start, end]) => start <= minute && minute < end) || [])[1] ?? null;
    return { ...room, windows, now, next, busyUntil, classes: taken.length };
  }).sort((a, b) => (Boolean(b.now) - Boolean(a.now))
    || (a.now && b.now ? (b.now[1] - minute) - (a.now[1] - minute) : (a.next?.[0] ?? 9999) - (b.next?.[0] ?? 9999))
    || a.label.localeCompare(b.label, "pl", { numeric: true }));
}

// Classes in each room on a day (one block for a class held for several groups), for the free-rooms grid.
export function roomDay(rows, date, keyOf = key => key) {
  const byRoom = new Map();
  const day = rows.filter(row => row.date === date && String(row.status || "aktywne") !== "wolne" && cleanRoom(row.room));
  for (const { row, audience, types } of sharedClasses(day)) {
    const start = timeToMinutes(String(row.start_time).slice(0, 5));
    const key = keyOf(roomKey(row.room));
    const list = byRoom.get(key) || [];
    list.push({ id: String(row.id), start, end: start + (Number(row.duration_min) || 90), subject: row.subject || "Zajęcia", type: [...types].join(" + "),
      teacher: row.instructor || "", room: cleanRoom(row.room), plan: [...audience.keys()].join(", "),
      groups: [...new Set([...audience.values()].flatMap(groups => [...groups]))],
      audience: [...audience].map(([faculty, groups]) => [faculty, [...groups].join(", ")].filter(Boolean).join(" ")).join("; ") });
    byRoom.set(key, list);
  }
  byRoom.forEach(list => list.sort((a, b) => a.start - b.start));
  return byRoom;
}

// A class from the free-rooms grid in the shape of a calendar event, for the class details dialog.
export function roomClassEvent(item) {
  return { id: `room-${item.id}`, event_id: item.id, title: item.subject, type: item.type, start: minutesLabel(item.start),
    end: minutesLabel(item.end), room: item.room, teacher: item.teacher, groups: item.groups, plan: item.plan };
}

// Days off in the week's rows: ISO date → names (e.g. "Wszystkich Świętych") and the plans they are for
// (empty when they are for every plan).
export function daysOff(rows) {
  const days = new Map();
  for (const row of rows) {
    if (!isDayOff(row) || !row.date) continue;
    const day = days.get(row.date) || { names: [], plans: [] };
    const name = String(row.subject || "").trim();
    if (name && !day.names.includes(name)) day.names.push(name);
    if (row.faculty && row.faculty !== "all" && !day.plans.includes(row.faculty)) day.plans.push(row.faculty);
    days.set(row.date, day);
  }
  return days;
}

// The browsed plan in the address, so it can be shared: ?prowadzacy=…, ?sala=…, ?przedmiot=…[&kierunek=…][&rodzaj=…], ?wolne.
const PARAMS = { teacher: "prowadzacy", room: "sala", subject: "przedmiot" };
const PLAN_PARAM = "kierunek";
const KIND_PARAM = "rodzaj";
export function browseFromSearch(search) {
  const params = new URLSearchParams(search);
  if (params.get(PARAMS.teacher)) return { mode: "teacher", key: params.get(PARAMS.teacher).trim(), label: params.get(PARAMS.teacher).trim() };
  if (params.get(PARAMS.room)) return { mode: "room", key: roomKey(params.get(PARAMS.room)), label: cleanRoom(params.get(PARAMS.room)) };
  if (params.get(PARAMS.subject)?.trim()) {
    const label = params.get(PARAMS.subject).trim().replace(/\s+/g, " ");
    const kinds = [...new Set(String(params.get(KIND_PARAM) || "").split(",").map(value => value.trim()).filter(Boolean)
      .map(value => classKind(value).key))];
    return { mode: "subject", key: subjectKey(label), label, plan: params.get(PLAN_PARAM)?.trim() || null, kinds };
  }
  if (params.has("wolne")) return { mode: "free" };
  return { mode: "mine" };
}
export function browseSearch(search, browse) {
  const params = new URLSearchParams(search);
  [...Object.values(PARAMS), PLAN_PARAM, KIND_PARAM, "wolne"].forEach(name => params.delete(name));
  if (PARAMS[browse.mode] && browse.label) params.set(PARAMS[browse.mode], browse.label);
  if (browse.mode === "subject" && browse.label && browse.plan) params.set(PLAN_PARAM, browse.plan);
  if (browse.mode === "subject" && browse.label && browse.kinds?.length) params.set(KIND_PARAM, browse.kinds.join(","));
  if (browse.mode === "free") params.set("wolne", "");
  const text = params.toString().replace(/wolne=(&|$)/, "wolne$1").replace(/%2C/gi, ",");
  return text ? `?${text}` : "";
}
