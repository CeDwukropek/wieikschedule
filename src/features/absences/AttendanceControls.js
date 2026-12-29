import { useState } from "react";
import "./absences.css";
import { Check, UserX } from "lucide-react";

// "Byłem / Nie byłem" for one class occurrence, with the subject's absences against one's limit.
// attendance: { markFor(eventId), facultyOf(ev), summaryFor(faculty, subject), onMark(ev, status), onOpenPage? }
export default function AttendanceControls({ ev, date, attendance, onClose }) {
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  if (!attendance || !ev.event_id || ev.ghost) return null;
  const status = attendance.markFor(ev.event_id)?.status || null;
  const summary = attendance.summaryFor(attendance.facultyOf(ev), ev.title);
  const choose = async next => {
    setBusy(true); setError("");
    try {
      const saved = next === status ? null : next;
      await attendance.onMark(ev, saved);
      // A missed class: other groups' classes are offered at once, on the plan.
      if (saved === "absent" && attendance.onMissed) { onClose?.(); attendance.onMissed(ev, date); return; }
    }
    catch (failure) { setError(failure.message || "Nie udało się zapisać."); }
    finally { setBusy(false); }
  };
  const count = summary?.count ?? 0, limit = summary?.limit ?? null;
  return <section className="attendance" aria-label="Obecność">
    <h3>Obecność</h3>
    <div className="attendance-choices" role="group" aria-label="Twoja obecność na tych zajęciach">
      <button type="button" aria-pressed={status === "present"} disabled={busy} onClick={() => choose("present")}>
        <Check size={16} aria-hidden="true" />Byłem</button>
      <button type="button" aria-pressed={status === "absent"} data-absent disabled={busy} onClick={() => choose("absent")}>
        <UserX size={16} aria-hidden="true" />Nie byłem</button>
    </div>
    <p className="attendance-summary" data-level={summary?.level}>
      Nieobecności z przedmiotu: <strong>{count}{limit !== null ? ` / ${limit}` : ""}</strong>
      {limit === null && attendance.onOpenPage && <> · <button type="button" className="attendance-link" onClick={attendance.onOpenPage}>ustaw limit</button></>}
    </p>
    {status === "absent" && attendance.onMissed && <button type="button" className="button-secondary"
      onClick={() => { onClose?.(); attendance.onMissed(ev, date); }}>Znajdź odrobienie u innej grupy</button>}
    {error && <p role="alert" className="event-details-error">{error}</p>}
  </section>;
}
