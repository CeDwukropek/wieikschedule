import { useEffect, useId, useRef, useState } from "react";
import { Minus, Plus, X } from "lucide-react";
import { MAX_LIMIT } from "./limits";

// One's own limit of absences in a subject. A starosta's suggestion pre-fills it and can be taken back with
// "Użyj"; a starosta may also suggest the limit to their group.
export default function LimitSheet({ entry, onClose, onSave, canSuggest }) {
  const dialog = useRef(null), titleId = useId();
  const suggested = entry.suggested?.max ?? null;
  const [value, setValue] = useState(entry.limit ?? suggested ?? 2);
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  const [groupChoice, setGroupChoice] = useState(entry.groups[0] || "");
  useEffect(() => {
    const node = dialog.current, previous = document.activeElement;
    if (typeof node.showModal === "function") node.showModal(); else node.setAttribute("open", "");
    return () => { if (typeof node.close === "function" && node.open) node.close(); if (previous?.isConnected) previous.focus(); };
  }, []);
  const run = async action => {
    setBusy(true); setError("");
    try { await action(); onClose(); } catch (failure) { setError(failure.message || "Nie udało się zapisać."); setBusy(false); }
  };
  const groups = canSuggest ? entry.groups.filter(group => canSuggest(entry.faculty, group)) : [];
  return <dialog ref={dialog} className="sheet limit-sheet" aria-labelledby={titleId} aria-modal="true"
    onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}
    onClick={event => { if (event.target === event.currentTarget && !busy) onClose(); }}>
    <div className="sheet-content">
      <div className="sheet-grip" aria-hidden="true" />
      <header className="sheet-header">
        <div><p className="limit-sheet-eyebrow">Limit nieobecności</p><h2 id={titleId}>{entry.subject}</h2></div>
        <button type="button" className="icon-button" aria-label="Zamknij" disabled={busy} onClick={onClose}><X size={20} /></button>
      </header>
      <div className="limit-stepper" role="group" aria-label="Limit nieobecności">
        <button type="button" className="icon-button" aria-label="Mniej" disabled={busy || value <= 0} onClick={() => setValue(value - 1)}><Minus size={20} /></button>
        <output aria-live="polite" aria-label={`Limit: ${value}`}>{value}</output>
        <button type="button" className="icon-button" aria-label="Więcej" disabled={busy || value >= MAX_LIMIT} onClick={() => setValue(value + 1)}><Plus size={20} /></button>
      </div>
      {suggested !== null && <p className="limit-suggestion">
        Starosta proponuje limit {suggested}{entry.suggested.group ? ` (grupa ${entry.suggested.group})` : ""}
        {value === suggested ? <span className="limit-suggestion-done"> · Wpisano</span>
          : <> · <button type="button" onClick={() => setValue(suggested)}>Użyj</button></>}
      </p>}
      {error && <p role="alert" className="event-details-error">{error}</p>}
      <button type="button" className="button-primary" disabled={busy}
        onClick={() => run(() => onSave({ faculty: entry.faculty, subject: entry.subject, max: value }))}>Zapisz mój limit</button>
      {entry.limit !== null && <button type="button" className="button-secondary" disabled={busy}
        onClick={() => run(() => onSave({ faculty: entry.faculty, subject: entry.subject, max: null }))}>Usuń limit</button>}
      {groups.length > 0 && <div className="limit-group">
        <p>Jako starosta możesz zaproponować ten limit grupie. Każdy i tak ustawia swój.</p>
        {groups.length > 1 && <select className="settings-select" value={groupChoice} onChange={event => setGroupChoice(event.target.value)}
          aria-label="Grupa">{groups.map(group => <option key={group} value={group}>{group}</option>)}</select>}
        <button type="button" className="button-secondary" disabled={busy}
          onClick={() => run(() => onSave({ faculty: entry.faculty, subject: entry.subject, group: groups.length > 1 ? groupChoice : groups[0], max: value }))}>
          Zaproponuj {value} grupie {groups.length > 1 ? groupChoice : groups[0]}</button>
      </div>}
    </div>
  </dialog>;
}
