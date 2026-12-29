import { useMemo, useState } from "react";
import { Check, ChevronRight, Eye, Plus, ShieldCheck } from "lucide-react";
import { KindChip } from "../../features/plan-items/PlanItemSummary";
import { countdown, describeAudience, describeItemTime, kindOf, upcomingItems } from "../../features/plan-items/planItemLogic";
import { toIsoDate } from "../../utils/date";

const plusDays = (date, days) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);

// One term: tap opens its details; the round button marks it done (or not) for the signed-in person.
function TermRow({ item, today, onOpen, onState }) {
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  const done = item.my_state?.progress === "done";
  const toggle = async () => {
    setBusy(true); setError("");
    try { await onState(item.id, { progress: done ? "todo" : "done" }); }
    catch (failure) { setError(failure.message || "Nie udało się zapisać."); }
    finally { setBusy(false); }
  };
  return <li className="term-row" data-done={done || undefined} style={{ "--kind": kindOf(item).color }}>
    {onState && <button type="button" className="term-check" aria-pressed={done} disabled={busy} onClick={toggle}
      aria-label={done ? `Oznacz jako niezrobione: ${item.title}` : `Oznacz jako zrobione: ${item.title}`}>
      {done && <Check size={14} aria-hidden="true" />}
    </button>}
    <button type="button" className="term-row-main" aria-haspopup="dialog" onClick={() => onOpen(item)}>
      <span className="plan-item-meta"><KindChip item={item} /><span>{countdown(item.date, today)}</span>
        {item.state === "review" && <span className="upcoming-review">do sprawdzenia</span>}</span>
      <strong>{item.title}</strong>
      <span className="term-row-when">{describeItemTime(item)} · {item.subject || describeAudience(item)}</span>
    </button>
    {error && <p role="alert" className="event-details-error">{error}</p>}
  </li>;
}

// "Najbliższe | Sesja" above the terms: the list of all terms, or the session with its exams.
export function TermsTabs({ shown, onShow }) {
  return <div className="terms-tabs" role="group" aria-label="Widok terminów">
    <button type="button" aria-pressed={shown !== "sesja"} onClick={() => onShow("")}>Najbliższe</button>
    <button type="button" aria-pressed={shown === "sesja"} onClick={() => onShow("sesja")}>Sesja</button>
  </div>;
}

// Kolokwia, reports, entry tests and deadlines in one list: missed ones first, then this week and later.
export default function TermsPage({ items = [], hidden = [], today, onOpen, onState, onShow, onAdd, starosta, error, onRetry, available = true, onTab }) {
  const [kind, setKind] = useState("all");
  const kinds = useMemo(() => {
    const seen = new Map();
    for (const item of items) seen.set(item.kind || "inne", kindOf(item));
    return [...seen.entries()];
  }, [items]);
  const shown = kind === "all" ? items : items.filter(item => (item.kind || "inne") === kind);
  const { upcoming, overdue } = upcomingItems(shown, today, 366);
  const weekEnd = toIsoDate(plusDays(today, 6 - ((today.getDay() + 6) % 7)));
  const thisWeek = upcoming.filter(item => item.date <= weekEnd), later = upcoming.filter(item => item.date > weekEnd);
  const section = (title, rows, tone) => rows.length > 0 && <section className="terms-section" data-tone={tone}>
    <h2>{title} <span>{rows.length}</span></h2>
    <ul>{rows.map(item => <TermRow key={item.id} item={item} today={today} onOpen={onOpen} onState={onState} />)}</ul>
  </section>;

  return (
    <div className="page terms-page">
      <header className="page-header">
        <h1>Terminy</h1>
        {onTab && <TermsTabs shown="" onShow={onTab} />}
        {onAdd && <button type="button" className="page-header-action" onClick={onAdd}><Plus size={16} aria-hidden="true" />Dodaj</button>}
      </header>
      {!available && <p className="page-empty">Kolokwia i terminy nie są jeszcze włączone w tej wersji aplikacji.</p>}
      {error && <p role="alert" className="page-alert">Kolokwia i terminy są chwilowo niedostępne. ({error}){" "}
        <button type="button" className="underline" onClick={onRetry}>Spróbuj ponownie</button></p>}
      {starosta && <button type="button" className="settings-row terms-starosta" aria-haspopup="dialog" onClick={starosta.onOpen}>
        <ShieldCheck size={18} aria-hidden="true" />
        <span className="settings-row-text"><strong>Panel starosty</strong><small>Terminy grupy, zaproszenia i zgłoszenia</small></span>
        {starosta.count > 0 && <span className="plan-panel-count plan-panel-count-attention">{starosta.count} do sprawdzenia</span>}
        <ChevronRight size={16} aria-hidden="true" />
      </button>}
      {available && kinds.length > 1 && <div className="chips" role="group" aria-label="Rodzaj terminu">
        <button type="button" aria-pressed={kind === "all"} onClick={() => setKind("all")}>Wszystkie</button>
        {kinds.map(([key, value]) => <button key={key} type="button" aria-pressed={kind === key} style={{ "--kind": value.color }}
          onClick={() => setKind(kind === key ? "all" : key)}>{value.label}</button>)}
      </div>}
      {section("Zaległe", overdue, "alert")}
      {section("Ten tydzień", thisWeek)}
      {section("Później", later)}
      {available && !error && !overdue.length && !upcoming.length && <p className="page-empty">
        {kind === "all" ? "Nie ma nadchodzących kolokwiów ani terminów." : "Brak terminów tego rodzaju."}</p>}
      {onShow && hidden.length > 0 && <details className="terms-section terms-hidden">
        <summary>Ukryte u mnie ({hidden.length})</summary>
        <ul>{[...hidden].sort((a, b) => a.date.localeCompare(b.date)).map(item => <li key={item.id} className="term-row">
          <span className="term-row-main">
            <span className="plan-item-meta"><KindChip item={item} /><span>{describeAudience(item)}</span></span>
            <strong>{item.title}</strong>
            <span className="term-row-when">{describeItemTime(item)}{item.subject ? ` · ${item.subject}` : ""}</span>
          </span>
          <button type="button" className="hidden-row-show" onClick={() => onShow(item.id)} aria-label={`Pokaż znowu: ${item.title}`}>
            <Eye size={14} aria-hidden="true" />Pokaż</button>
        </li>)}</ul>
      </details>}
    </div>
  );
}
