// Absences per subject: one's marks, one's own limit and the limit a starosta suggested to one of one's groups.
export const absencesEnabled = () => process.env.REACT_APP_ABSENCES === "true";
export const subjectKey = (faculty, subject) => `${faculty}\u0000${String(subject || "").trim()}`;

// subjects: [{ faculty, subject, groups: [...] }] from one's plan; marks may also name subjects no longer in it.
export function summarize({ marks = [], limits = [], groupLimits = [], subjects = [] }) {
  const rows = new Map();
  const row = (faculty, subject) => {
    const key = subjectKey(faculty, subject);
    if (!rows.has(key)) rows.set(key, { key, faculty, subject: String(subject).trim(), groups: new Set(), absent: [], present: 0, limit: null, suggested: null });
    return rows.get(key);
  };
  for (const entry of subjects) for (const group of entry.groups || []) row(entry.faculty, entry.subject).groups.add(group);
  for (const entry of subjects) row(entry.faculty, entry.subject);
  for (const mark of marks) {
    const target = row(mark.faculty, mark.subject);
    if (mark.group) target.groups.add(mark.group);
    if (mark.status === "absent") target.absent.push(mark); else target.present += 1;
  }
  for (const limit of limits) row(limit.faculty, limit.subject).limit = limit.max_absences;
  for (const limit of groupLimits) {
    const target = rows.get(subjectKey(limit.faculty, limit.subject));
    if (target && target.groups.has(limit.group) && target.suggested === null) target.suggested = { max: limit.max_absences, group: limit.group };
  }
  return [...rows.values()].map(entry => {
    const limit = entry.limit ?? null;
    const count = entry.absent.length;
    const level = limit === null ? "none" : count > limit ? "over" : count === limit ? "at" : count === limit - 1 ? "near" : "ok";
    return { ...entry, groups: [...entry.groups].sort(), absent: entry.absent.sort((a, b) => a.date.localeCompare(b.date)), count, level };
  }).sort((a, b) => rank(a) - rank(b) || b.count - a.count || a.subject.localeCompare(b.subject, "pl"));
}
const RANK = { over: 0, at: 1, near: 2, ok: 3, none: 4 };
const rank = entry => (entry.count === 0 && entry.limit === null ? 5 : RANK[entry.level]);

export const atRisk = summary => summary.filter(entry => entry.level === "over" || entry.level === "at");
