import { useState } from "react";
import { Check, FolderOpen, Plus, Sparkles } from "lucide-react";
import { countdown, describeItemTime, kindOf } from "../plan-items/planItemLogic";
import { cleanSubjectNotes } from "../notes/subjectNotes";
import { examsLabel } from "../today/todayLogic";
import { classesToPass, passStatus } from "./sessionLogic";
import "../today/today.css";
import "./session.css";

const shortDate = iso => new Date(`${iso}T12:00:00`).toLocaleDateString("pl-PL", { day: "numeric", month: "numeric" });
const dayBlock = iso => {
  const date = new Date(`${iso}T12:00:00`);
  return { dow: date.toLocaleDateString("pl-PL", { weekday: "short" }).replace(".", ""), day: date.getDate(),
    month: date.toLocaleDateString("pl-PL", { month: "short" }).replace(".", "") };
};
const Kind = ({ item }) => <span className="today-kind" style={{ "--kind": kindOf(item).color }} title={kindOf(item).label}>{kindOf(item).short}</span>;
const typeShort = type => (/lab/i.test(type) ? "laboratorium" : /ćw|cw/i.test(type) ? "ćwiczenia" : /proj/i.test(type) ? "projekt" : type.toLowerCase());

// Where the notes of an exam's subject are: a link opens, a folder is read by one's own assistant, none can be added.
function ExamNotes({ subject, notes, onAskNotes, onAddNotes }) {
  const target = notes[subject];
  if (!target) return onAddNotes ? <button type="button" className="session-notes-add" onClick={onAddNotes}>
    <Plus size={16} aria-hidden="true" />Podepnij notatki do przedmiotu</button> : null;
  return <div className="session-notes">
    <FolderOpen size={16} aria-hidden="true" />
    <span>{target.url ? new URL(target.url).hostname.replace(/^www\./, "") : `Odysseus · ${target.folder}`}</span>
    {target.url && <a className="today-button" href={target.url} target="_blank" rel="noreferrer noopener">Otwórz</a>}
    {target.folder && onAskNotes && <button type="button" className="today-button is-accent" onClick={() => onAskNotes(subject)}>
      <Sparkles size={14} aria-hidden="true" />Powtórka z AI</button>}
  </div>;
}

// The session: exams with a countdown and notes by each subject, and the classes to pass before it.
export default function SessionView({ session, items = [], events = [], today, subjectNotes, passed = {}, onPassed, onOpen, onAdd,
  onAskNotes, onAddNotes }) {
  const notes = cleanSubjectNotes(subjectNotes);
  const classes = classesToPass(events);
  const done = classes.filter(entry => passed[entry.key]).length;
  const [error, setError] = useState("");
  const toggle = entry => {
    setError("");
    try { onPassed(entry.key, !passed[entry.key]); }
    catch (failure) { setError(failure.message || "Nie udało się zapisać."); }
  };
  const { next, main, exams, days } = session;

  return <div className="session-view">
    {next ? <section className="session-summary" aria-label="Podsumowanie sesji">
      <div className="session-summary-top">
        <div>
          <span className="session-eyebrow">Sesja{session.from && session.to ? ` · ${shortDate(session.from)}–${shortDate(session.to)}` : ""}</span>
          <strong>{days === 0 ? "Pierwszy egzamin dziś" : "Do pierwszego egzaminu"}</strong>
        </div>
        {days > 0 && <span className="session-days">{days}<small> {days === 1 ? "dzień" : "dni"}</small></span>}
      </div>
      <div className="session-stats">
        <div><span>Egzaminy</span><strong>{main.length ? examsLabel(main.length) : "brak"}</strong></div>
        {classes.length > 0 && <div><span>Zaliczenia</span><strong className="session-progress">{done}/{classes.length}
          <span className="session-bar" role="progressbar" aria-label="Zaliczone zajęcia" aria-valuemin={0} aria-valuemax={classes.length}
            aria-valuenow={done}><span style={{ width: `${Math.round((done / classes.length) * 100)}%` }} /></span></strong></div>}
      </div>
    </section> : <section className="today-card session-empty">
      <p>Nie ma jeszcze wpisanych egzaminów. Dodaj je jako termin rodzaju „Egzamin” albo poproś o to starostę.</p>
      {onAdd && <button type="button" className="today-button is-accent" onClick={onAdd}><Plus size={16} aria-hidden="true" />Dodaj egzamin</button>}
    </section>}

    {exams.length > 0 && <section className="today-section" aria-labelledby="session-exams">
      <h2 id="session-exams">Egzaminy</h2>
      <ul className="session-exams">{exams.map(item => {
        const block = dayBlock(item.date), resit = item.kind === "poprawa";
        const left = countdown(item.date, today);
        return <li key={item.id} className="session-exam" data-resit={resit || undefined}>
          <button type="button" className="session-exam-main" aria-haspopup="dialog" onClick={() => onOpen(item)}>
            <span className="session-date" aria-hidden="true"><small>{block.dow}</small><strong>{block.day}</strong><small>{block.month}</small></span>
            <span className="session-exam-text">
              <span className="session-exam-title"><Kind item={item} /><strong>{item.subject || item.title}</strong></span>
              <small>{describeItemTime(item)}{item.subject && item.title && !/^(egzamin|poprawa)$/i.test(item.title) ? ` · ${item.title}` : ""}</small>
            </span>
            <em data-soon={item === next || undefined}>{left}</em>
          </button>
          {!resit && item.subject && <ExamNotes subject={item.subject} notes={notes} onAskNotes={onAskNotes} onAddNotes={onAddNotes} />}
        </li>;
      })}</ul>
    </section>}

    {classes.length > 0 && <section className="today-section" aria-labelledby="session-pass">
      <div className="today-section-head">
        <h2 id="session-pass">Zaliczenia przed sesją</h2>
        {onPassed && <span>dotknij, by odhaczyć</span>}
      </div>
      <ul className="session-pass">{classes.map(entry => {
        const ok = Boolean(passed[entry.key]);
        const { overdue, next: upcoming } = ok ? { overdue: [], next: null } : passStatus(entry, items, today);
        const note = ok ? "zaliczone" : overdue.length ? `zaległe: ${kindOf(overdue[0]).short} ${overdue[0].title}`
          : upcoming ? `${kindOf(upcoming).short} ${describeItemTime(upcoming).split(",").slice(0, 2).join(",")} · ${countdown(upcoming.date, today)}` : "";
        return <li key={entry.key}>
          <button type="button" className="session-pass-row" aria-pressed={ok} disabled={!onPassed} onClick={() => toggle(entry)}
            aria-label={`${entry.subject}, ${typeShort(entry.type)}: ${ok ? "zaliczone" : "niezaliczone"}`}>
            <span className="session-check" data-on={ok || undefined}>{ok && <Check size={14} aria-hidden="true" />}</span>
            <span className="session-pass-text"><strong>{entry.subject}, {typeShort(entry.type)}</strong>
              {note && <small data-tone={ok ? "ok" : overdue.length ? "alert" : undefined}>{note}</small>}</span>
          </button>
        </li>;
      })}</ul>
      {error && <p role="alert" className="event-details-error">{error}</p>}
    </section>}
  </div>;
}
