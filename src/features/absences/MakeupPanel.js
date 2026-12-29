import { useState } from "react";
import "./absences.css";
import { AlertTriangle, MessageSquare, PenLine, X } from "lucide-react";
import { toIsoDate } from "../../utils/date";

const dayLabel = date => date.toLocaleDateString("pl-PL", { weekday: "short", day: "numeric", month: "numeric" });

// Bottom panel while a makeup is chosen on the plan: what was missed, the chosen slot and the ways to write it down.
export default function MakeupPanel({ missed, date, slots, selected, onClose, onConfirm, onManual, onAsk, viewedWeekStart, onShowWeek }) {
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  const chosen = slots.find(slot => slot.ev.event_id === selected) || null;
  const inWeek = slots.filter(slot => toIsoDate(slot.weekStart) === toIsoDate(viewedWeekStart));
  const otherWeek = !inWeek.length && slots[0];
  const confirm = async () => {
    setBusy(true); setError("");
    try { await onConfirm(chosen); } catch (failure) { setError(failure.message || "Nie udało się wpisać odrobienia."); setBusy(false); }
  };
  return <section className="makeup-panel" aria-label="Odrobienie zajęć" aria-live="polite">
    <header className="makeup-panel-header">
      <div>
        <p className="makeup-panel-eyebrow">Odrobienie · {missed.type || "zajęcia"} z {dayLabel(date)}</p>
        <h2>{missed.title}</h2>
      </div>
      <button type="button" className="icon-button" aria-label="Zakończ wybieranie odrobienia" disabled={busy} onClick={onClose}><X size={18} /></button>
    </header>
    {!chosen && <>
      <p className="makeup-panel-text">
        {slots.length ? `Wybierz termin innej grupy (${slots.length} w ciągu 14 dni).` : "Żadna inna grupa nie ma tych zajęć w ciągu 14 dni bez kolizji z Twoimi labami i ćwiczeniami."}
      </p>
      {slots.length > 0 && <p className="makeup-legend"><span data-tone="free" />wolny termin<span data-tone="lecture" />koliduje z wykładem</p>}
      {otherWeek && <button type="button" className="button-secondary" onClick={() => onShowWeek(otherWeek.weekStart)}>
        Pokaż tydzień z terminem ({dayLabel(otherWeek.date)})</button>}
    </>}
    {chosen && <div className="makeup-choice">
      <p><strong>Grupa {chosen.ev.groups?.join(", ") || "inna"}</strong> · {dayLabel(chosen.date)}, {chosen.ev.start}–{chosen.ev.end}{chosen.ev.room ? ` · sala ${chosen.ev.room}` : ""}</p>
      {chosen.clash === "lecture" && <p className="makeup-warning"><AlertTriangle size={15} aria-hidden="true" />
        Koliduje z wykładem{chosen.clashWith.length ? `: ${chosen.clashWith.join(", ")}` : ""}.</p>}
      <p className="makeup-panel-text">Zajęcia trafią do Twojego planu jako odrobienie. Zapytaj prowadzącego o zgodę.</p>
      {onConfirm ? <button type="button" className="button-primary" disabled={busy} onClick={confirm}>{busy ? "Wpisywanie…" : "Wpisz odrobienie"}</button>
        : <p className="makeup-panel-text">Zaloguj się, aby wpisać odrobienie do planu.</p>}
    </div>}
    {error && <p role="alert" className="event-details-error">{error}</p>}
    <div className="makeup-panel-more">
      {onManual && <button type="button" onClick={onManual}><PenLine size={15} aria-hidden="true" />Wpisz ręcznie</button>}
      {onAsk && <button type="button" onClick={onAsk}><MessageSquare size={15} aria-hidden="true" />Zapytaj asystenta</button>}
    </div>
  </section>;
}
