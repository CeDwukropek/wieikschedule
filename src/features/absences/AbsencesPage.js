import { useState } from "react";
import "./absences.css";
import { AlertTriangle, ChevronDown } from "lucide-react";
import LimitSheet from "./LimitSheet";

const dateLabel = mark => new Date(`${mark.date}T12:00:00`).toLocaleDateString("pl-PL", { weekday: "short", day: "numeric", month: "numeric" })
  + (mark.start_time ? `, ${String(mark.start_time).slice(0, 5)}` : "");
const LEVEL_TEXT = { over: "Przekroczony limit", at: "Limit wykorzystany", near: "Jeszcze jedna nieobecność do limitu" };

// Absences per subject against one's own limits; a tap on the counter sets the limit.
export default function AbsencesPage({ summary = [], ready, error, onRetry, onSaveLimit, canSuggest, onUnmark, signedIn }) {
  const [editing, setEditing] = useState(null);
  const [openKey, setOpenKey] = useState(null);
  const risky = summary.filter(entry => entry.level === "over" || entry.level === "at");
  const listed = summary.filter(entry => entry.count > 0 || entry.limit !== null);
  const rest = summary.filter(entry => entry.count === 0 && entry.limit === null);
  const editingEntry = editing && summary.find(entry => entry.key === editing);
  const row = entry => {
    const open = openKey === entry.key;
    const ratio = entry.limit ? Math.min(1, entry.count / entry.limit) : entry.limit === 0 && entry.count ? 1 : 0;
    return <li key={entry.key} className="absence-row" data-level={entry.level}>
      <div className="absence-row-top">
        <button type="button" className="absence-row-name" aria-expanded={open} onClick={() => setOpenKey(open ? null : entry.key)}
          disabled={!entry.count}>
          <strong>{entry.subject}</strong>
          <small>{LEVEL_TEXT[entry.level] || (entry.count ? `${entry.count} ${entry.count === 1 ? "nieobecność" : "nieobecności"}` : "Bez nieobecności")}</small>
          {entry.count > 0 && <ChevronDown size={14} aria-hidden="true" className={open ? "is-rotated" : ""} />}
        </button>
        <button type="button" className="absence-count" onClick={() => setEditing(entry.key)}
          aria-label={entry.limit === null ? `Ustaw limit: ${entry.subject}` : `Limit ${entry.subject}: ${entry.count} z ${entry.limit}. Zmień limit`}>
          {entry.limit === null ? (entry.count ? `${entry.count} · Ustaw limit` : "Ustaw limit") : `${entry.count} / ${entry.limit}`}
        </button>
      </div>
      {entry.limit !== null && <div className="absence-bar" aria-hidden="true"><span style={{ width: `${ratio * 100}%` }} /></div>}
      {open && <ul className="absence-dates">{entry.absent.map(mark => <li key={mark.event_id}>
        <span>{dateLabel(mark)}{mark.class_type ? ` · ${mark.class_type}` : ""}</span>
        {onUnmark && <button type="button" onClick={() => onUnmark(mark)} aria-label={`Usuń nieobecność ${dateLabel(mark)}`}>Usuń</button>}
      </li>)}</ul>}
    </li>;
  };
  return <div className="page absences-page">
    <header className="page-header"><h1>Nieobecności</h1></header>
    {!signedIn && <p className="page-empty">Zaloguj się w Ustawieniach, aby zapisywać nieobecności i limity.</p>}
    {error && <p role="alert" className="page-alert">{error} <button type="button" className="underline" onClick={onRetry}>Spróbuj ponownie</button></p>}
    {signedIn && !ready && !error && <p className="page-empty" role="status">Wczytywanie nieobecności…</p>}
    {risky.length > 0 && <p className="absence-alert" role="note"><AlertTriangle size={16} aria-hidden="true" />
      {risky.length === 1 ? `${risky[0].subject}: ${LEVEL_TEXT[risky[0].level].toLowerCase()}.` : `Limit wykorzystany lub przekroczony w ${risky.length} przedmiotach.`}
    </p>}
    {signedIn && ready && <>
      {listed.length > 0 && <ul className="absence-list">{listed.map(row)}</ul>}
      {!listed.length && <p className="page-empty">Nie masz jeszcze nieobecności. Zaznacz „Nie byłem” w szczegółach zajęć.</p>}
      {rest.length > 0 && <details className="absence-rest">
        <summary>Pozostałe przedmioty ({rest.length})</summary>
        <ul className="absence-list">{rest.map(row)}</ul>
      </details>}
    </>}
    {editingEntry && <LimitSheet entry={editingEntry} onClose={() => setEditing(null)} onSave={onSaveLimit} canSuggest={canSuggest} />}
  </div>;
}
