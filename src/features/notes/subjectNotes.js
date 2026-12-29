// Where a person keeps their notes for a subject: a folder in their own Odysseus (relative to the folder the
// Odysseus owner allowed, e.g. "Sem3/MUD") or an ordinary link (e.g. Google Drive). Kept in the person's settings
// as {subjectName: {folder} | {url}}; the notes themselves never pass through this app.
export const MAX_NOTE_LINKS = 60;
const MAX_FOLDER = 512;
const MAX_URL = 2048;

// What the person typed, as a saved target; null when the field is empty or not usable.
export function noteTarget(value) {
  const text = String(value || "").trim();
  if (!text) return null;
  if (/^[a-z][a-z0-9+.-]*:/i.test(text)) {
    try {
      const url = new URL(text);
      // Only web links and Obsidian's own links; never javascript: or data:.
      if (!["https:", "http:", "obsidian:"].includes(url.protocol) || text.length > MAX_URL) return null;
      return { url: url.href };
    } catch { return null; }
  }
  const folder = text.replace(/\\/g, "/").replace(/\/+/g, "/").replace(/^\/|\/$/g, "");
  if (!folder || folder.length > MAX_FOLDER || folder.split("/").some(part => part === ".." || part === "." || part.startsWith(".")))
    return null;
  return { folder };
}

// The text shown in the field for a saved target.
export function noteTargetText(target) {
  return target?.url || target?.folder || "";
}

// Saved targets, without anything malformed (settings come from other devices and older versions too).
export function cleanSubjectNotes(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return Object.fromEntries(Object.entries(value).slice(0, MAX_NOTE_LINKS * 2)
    .map(([name, target]) => [name, noteTarget(noteTargetText(target))]).filter(([name, target]) => name && target));
}

// Subject -> folder links for the person's own Odysseus (links to other places are of no use to it).
export function notesForAgent(subjectNotes) {
  return Object.entries(cleanSubjectNotes(subjectNotes)).filter(([, target]) => target.folder)
    .slice(0, MAX_NOTE_LINKS).map(([subject, target]) => ({ subject: subject.slice(0, 256), folder: target.folder }));
}

// Subjects (as in the plan) with their notes attached, for the class details.
export function withSubjectNotes(subjects = {}, subjectNotes = {}) {
  const notes = cleanSubjectNotes(subjectNotes);
  if (!Object.keys(notes).length) return subjects;
  return Object.fromEntries(Object.entries(subjects).map(([code, subject]) =>
    [code, notes[subject?.name] ? { ...subject, notes: notes[subject.name] } : subject]));
}
