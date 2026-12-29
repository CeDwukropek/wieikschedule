import { useEffect, useState } from "react";
import { Check, ChevronRight, DoorOpen, NotebookText, Sparkles, AlertTriangle } from "lucide-react";
import { countdown, describeItemTime, kindOf, upcomingItems } from "../plan-items/planItemLogic";
import { eventSubject } from "../schedule/components/EventCard";
import { subjectTextColor } from "../schedule/logic/subjectColors";
import { splitTeacherDisplay } from "../schedule/logic/teacherDisplay";
import { timeToMinutes } from "../../utils/time";
import { toIsoDate } from "../../utils/date";
import { breaks, classesLabel, dayState, examsLabel, duration, minutesOf, nextClassDay, plusDays, sessionExams } from "./todayLogic";
import "./today.css";

// The time of day, moved on every half minute while the page is shown (the countdown to the next class).
function useNow() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const tick = () => setNow(new Date());
    const timer = setInterval(tick, 30000);
    const onVisible = () => { if (document.visibilityState === "visible") tick(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", onVisible); };
  }, []);
  return now;
}

// The kind of a term as a short tinted badge (Kol., Spr., Wej.), as on the plan's tiles.
function KindChip({ item }) {
  const kind = kindOf(item);
  return <span className="today-kind" style={{ "--kind": kind.color }} title={kind.label}>{kind.short}</span>;
}
const shortDate = iso => new Date(`${iso}T12:00:00`).toLocaleDateString("pl-PL", { weekday: "short", day: "numeric", month: "numeric" });
const typeLabel = ev => [ev.type, ev.groups?.length ? ev.groups.join(", ") : ""].filter(Boolean).join(" · ");
const longDate = date => date.toLocaleDateString("pl-PL", { weekday: "long", day: "numeric", month: "long" });
const capital = text => text.charAt(0).toUpperCase() + text.slice(1);
function dayName(date, today) {
  const days = Math.round((date - new Date(today.getFullYear(), today.getMonth(), today.getDate())) / 864e5);
  if (days === 1) return "Jutro";
  return capital(date.toLocaleDateString("pl-PL", { weekday: "long" })) + (days > 6 ? ` ${date.toLocaleDateString("pl-PL", { day: "numeric", month: "numeric" })}` : "");
}

// Notes of the class's subject: a link opens, a folder in one's own Odysseus is read by the assistant.
function NotesButton({ subject, onAskNotes }) {
  const notes = subject?.notes;
  if (notes?.url) return <a className="today-button" href={notes.url} target="_blank" rel="noreferrer noopener">
    <NotebookText size={16} aria-hidden="true" />Notatki</a>;
  if (notes?.folder && onAskNotes) return <button type="button" className="today-button" onClick={() => onAskNotes(subject.name)}>
    <NotebookText size={16} aria-hidden="true" />Notatki</button>;
  return null;
}

// The next (or ongoing) class: what, how long until it starts, where, and what is due on it.
function ClassHero({ ev, date, label, timer, subjects, onOpenEvent, onBrowse, onAskNotes }) {
  const subject = eventSubject(ev, subjects);
  const tint = subjectTextColor(subject.color) || "#a3a3a3";
  const teacher = splitTeacherDisplay(ev.teacher).join(", ");
  return <section className="today-hero" style={{ "--subject": tint }} aria-label={label}>
    <div className="today-hero-top">
      <div className="today-hero-title">
        <span className="today-eyebrow">{label}</span>
        <h2>{subject.name || ev.title}</h2>
        <span className="today-hero-sub">{typeLabel(ev)}</span>
      </div>
      {timer && <div className="today-timer" aria-live="polite"><span>{timer.label}</span><strong>{timer.value}</strong></div>}
    </div>
    <div className="today-tiles">
      <div><span>Godzina</span><strong>{ev.start}–{ev.end}</strong></div>
      {ev.room && onBrowse ? <button type="button" onClick={() => onBrowse({ room: ev.room })} title="Plan tej sali">
        <span>Sala · plan sali</span><strong>{ev.room}<ChevronRight size={14} aria-hidden="true" /></strong></button>
        : <div><span>Sala</span><strong>{ev.room || "—"}</strong></div>}
    </div>
    {(ev.entries || []).map(item => <div key={item.id} className="today-entry">
      <KindChip item={item} /><span>Na tych zajęciach: {item.title}</span>
    </div>)}
    <div className="today-hero-actions">
      <span className="today-hero-teacher">{teacher}</span>
      <span className="today-hero-buttons">
        <NotesButton subject={subject} onAskNotes={onAskNotes} />
        <button type="button" className="today-button is-primary" aria-haspopup="dialog" onClick={() => onOpenEvent(ev, date)}>Szczegóły</button>
      </span>
    </div>
  </section>;
}

// One's day at a glance: the next class with a countdown, the rest of the day, the nearest terms and the session.
export default function TodayPage({
  today, days = [], subjects = {}, items = [], risky = [], groupsLabel, hasPlan = true, loading = false,
  attendance, onOpenEvent, onBrowse, onFreeRooms, onOpenItem, onOpenTerms, onOpenSession, onOpenAbsences,
  onMarkDay, onShowDay, onAssistant, onAskNotes, onSetup,
}) {
  const now = useNow();
  const todayIso = toIsoDate(today);
  const todayEntry = days.find(entry => toIsoDate(entry.date) === todayIso) || { date: today, classes: [] };
  const classes = todayEntry.classes;
  const state = dayState(classes, minutesOf(now));
  const ahead = nextClassDay(days, today);
  const gaps = breaks(classes);
  const { upcoming } = upcomingItems(items, today, 14);
  const open = upcoming.filter(item => item.my_state?.progress !== "done");
  const dueSoon = open.filter(item => item.timing === "due" && item.date <= toIsoDate(plusDays(today, 1)));
  const nextTerms = open.filter(item => !dueSoon.includes(item)).slice(0, 3);
  const session = sessionExams(items, today, { near: 45 });
  // Classes over today with no mark yet: one tap marks them all as attended.
  const unmarked = attendance ? state.done.filter(ev => ev.event_id && !attendance.markFor(ev.event_id)) : [];
  const [marking, setMarking] = useState(false), [markError, setMarkError] = useState("");
  const markAll = async () => {
    setMarking(true); setMarkError("");
    try { await onMarkDay(unmarked); }
    catch (failure) { setMarkError(failure.message || "Nie udało się zapisać."); }
    finally { setMarking(false); }
  };
  const nowMin = minutesOf(now);

  let hero = null;
  if (state.current) hero = { ev: state.current, date: today, label: "Trwają zajęcia",
    timer: { label: "do końca", value: duration(timeToMinutes(state.current.end) - nowMin) } };
  else if (state.next) hero = { ev: state.next, date: today, label: "Następne zajęcia",
    timer: { label: "start za", value: duration(timeToMinutes(state.next.start) - nowMin) } };
  else if (ahead) hero = { ev: ahead.classes[0], date: ahead.date, label: `${dayName(ahead.date, today)} zaczynasz`,
    timer: { label: "", value: ahead.classes[0].start } };

  return <div className="page today-page">
    <header className="page-header today-header">
      <div>
        <h1>Dziś</h1>
        <p>{capital(longDate(today))}{groupsLabel ? ` · ${groupsLabel}` : ""}</p>
      </div>
      {onAssistant && <button type="button" className="today-ai" aria-label="Asystent AI" onClick={onAssistant}><Sparkles size={18} aria-hidden="true" /></button>}
    </header>

    {!hasPlan && <section className="today-card">
      <p>Wybierz swój plan i grupy, a tutaj zobaczysz najbliższe zajęcia.</p>
      {onSetup && <button type="button" className="today-button is-accent" onClick={onSetup}>Wybierz plan</button>}
    </section>}
    {hasPlan && loading && !classes.length && <p className="page-empty" role="status">Wczytywanie planu…</p>}

    {hasPlan && !loading && !state.current && !state.next && <section className="today-card today-done">
      <div className="today-done-head">
        <span className="today-done-icon"><Check size={22} aria-hidden="true" /></span>
        <span><strong>{classes.length ? "Na dziś koniec zajęć" : "Dziś nie masz zajęć"}</strong>
          {classes.length > 0 && <small>Ostatnie skończyły się o {classes[classes.length - 1].end}</small>}</span>
      </div>
      {unmarked.length > 0 && onMarkDay && <div className="today-attendance">
        <span>Czy dziś była jakaś nieobecność?</span>
        <div>
          <button type="button" className="today-button is-accent" disabled={marking} onClick={markAll}>Nie, żadnej</button>
          <button type="button" className="today-button" onClick={onShowDay}>Tak, zaznacz</button>
        </div>
        {markError && <p role="alert" className="event-details-error">{markError}</p>}
      </div>}
    </section>}

    {hero && <ClassHero {...hero} subjects={subjects} onOpenEvent={onOpenEvent} onBrowse={onBrowse} onAskNotes={onAskNotes} />}
    {!state.current && !state.next && ahead && <p className="today-note">
      {classesLabel(ahead.classes.length)}, {ahead.classes[0].start}–{ahead.classes[ahead.classes.length - 1].end}</p>}

    {classes.length > 0 && (state.current || state.next) && <section className="today-section" aria-labelledby="today-list">
      <div className="today-section-head">
        <h2 id="today-list">Plan na dziś</h2>
        <span>{classesLabel(classes.length)} · koniec {classes[classes.length - 1].end}</span>
      </div>
      <ol className="today-list">
        {classes.map(ev => {
          const subject = eventSubject(ev, subjects);
          const gap = gaps.find(entry => entry.after === ev);
          const done = state.done.includes(ev), active = ev === state.current || ev === state.next;
          return <li key={ev.id || `${ev.event_id}-${ev.start}`} className="today-list-item">
            {gap && <div className="today-gap">
              <span>Okienko {duration(gap.minutes)}</span>
              {onFreeRooms && <button type="button" onClick={onFreeRooms}><DoorOpen size={14} aria-hidden="true" />Wolne sale</button>}
            </div>}
            <button type="button" className="today-row" data-done={done || undefined} data-active={active || undefined}
              style={{ "--subject": subjectTextColor(subject.color) || "#a3a3a3" }} aria-haspopup="dialog" onClick={() => onOpenEvent(ev, today)}>
              <span className="today-row-time">{ev.start}</span>
              <span className="today-row-dot" aria-hidden="true" />
              <span className="today-row-main"><strong>{subject.name || ev.title}</strong><small>{[ev.type, ev.room].filter(Boolean).join(" · ")}</small></span>
              {done && attendance?.markFor(ev.event_id)?.status === "absent" && <span className="today-row-mark">nieobecność</span>}
              {(ev.entries || []).slice(0, 2).map(item => <KindChip key={item.id} item={item} />)}
            </button>
          </li>;
        })}
      </ol>
    </section>}

    {dueSoon.length > 0 && <section className="today-section" aria-labelledby="today-due">
      <h2 id="today-due">Do oddania</h2>
      <ul className="today-terms">{dueSoon.map(item => <li key={item.id}><button type="button" className="today-term" onClick={() => onOpenItem(item)}>
        <KindChip item={item} /><span><strong>{item.subject ? `${item.subject}: ${item.title}` : item.title}</strong><small>{describeItemTime(item)}</small></span>
        <em>{countdown(item.date, today)}</em></button></li>)}</ul>
    </section>}

    {(nextTerms.length > 0 || session.exams.length > 0) && <section className="today-section" aria-labelledby="today-terms">
      <div className="today-section-head">
        <h2 id="today-terms">Najbliższe terminy</h2>
        {onOpenTerms && <button type="button" className="today-link" onClick={onOpenTerms}>Wszystkie</button>}
      </div>
      <ul className="today-terms">
        {nextTerms.map(item => <li key={item.id}><button type="button" className="today-term" onClick={() => onOpenItem(item)}>
          <KindChip item={item} /><span><strong>{item.subject || item.title}</strong><small>{describeItemTime(item)}{item.subject ? ` · ${item.title}` : ""}</small></span>
          <em data-soon={item.date <= toIsoDate(plusDays(today, 3)) || undefined}>{countdown(item.date, today)}</em></button></li>)}
        {session.main.length > 0 && session.near && onOpenSession && <li><button type="button" className="today-session" onClick={onOpenSession}>
          <span className="today-session-days"><strong>{session.days}</strong><small>{session.days === 1 ? "dzień" : "dni"}</small></span>
          <span><strong>Sesja</strong><small>{examsLabel(session.main.length)} · pierwszy {shortDate(session.main[0].date)}</small></span>
          <ChevronRight size={18} aria-hidden="true" />
        </button></li>}
      </ul>
    </section>}

    {risky.length > 0 && <section className="today-section" aria-label="Nieobecności">
      {risky.slice(0, 2).map(entry => <button key={entry.key} type="button" className="today-risk" onClick={onOpenAbsences}>
        <AlertTriangle size={18} aria-hidden="true" />
        <span><strong>{entry.subject}: {entry.count} z {entry.limit} nieobecności</strong>
          <small>{entry.level === "near" ? "jeszcze jedna i limit wyczerpany" : entry.level === "at" ? "limit wyczerpany" : "limit przekroczony"}</small></span>
      </button>)}
    </section>}
  </div>;
}
