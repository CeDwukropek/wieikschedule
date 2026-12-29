import { ChevronLeft, ChevronRight, ChevronDown, Search, Sparkles, Undo2 } from "lucide-react";
import { kindOf, countdown } from "../../features/plan-items/planItemLogic";

// Top of the Plan page: what is shown, search and the assistant, then the week/day navigation and the next term.
export default function PlanHeader({
  title = "Plan zajęć",
  subtitle,
  onSubtitle,
  viewMode,
  onViewMode,
  weekNavigation = {},
  weekSelection = {},
  dayNavigation = {},
  daySelection = {},
  onSearch,
  onAssistant,
  nextTerm,
  today,
  dateBar = false,
}) {
  const isWeek = viewMode === "week";
  const nav = isWeek ? {
    prev: weekNavigation.onPrevWeek, next: weekNavigation.onNextWeek, reset: weekNavigation.onResetWeek,
    canPrev: weekNavigation.canGoPrevWeek, canNext: weekNavigation.canGoNextWeek, current: weekNavigation.isCurrentWeek,
    label: weekNavigation.viewedWeekRange,
  } : {
    prev: dayNavigation.onPrevDay, next: dayNavigation.onNextDay, reset: dayNavigation.onResetDay,
    canPrev: dayNavigation.canGoPrevDay, canNext: dayNavigation.canGoNextDay, current: dayNavigation.isCurrentDay,
    label: dayNavigation.currentDayLabel,
  };
  const options = isWeek ? weekSelection.options || [] : daySelection.options || [];
  const selected = isWeek ? weekSelection.selection : daySelection.selection;
  const choose = value => (isWeek ? weekSelection.onChange?.(Number(value)) : daySelection.onChange?.(value));
  const term = nextTerm?.item;
  const layout = <div className="segmented" role="group" aria-label="Układ planu">
    <button type="button" aria-pressed={isWeek} onClick={() => onViewMode("week")}
      aria-label="Przełącz na widok tygodnia">Tydz.</button>
    <button type="button" aria-pressed={!isWeek} onClick={() => onViewMode("day")}
      aria-label="Przełącz na widok dnia">Dzień</button>
  </div>;

  return (
    <header className="plan-header">
      <div className="plan-header-top">
        <div className="plan-header-title">
          <h1>{title}</h1>
          {subtitle && (onSubtitle
            ? <button type="button" className="plan-header-subtitle" onClick={onSubtitle} title="Zmień plan i grupy">{subtitle}</button>
            : <p className="plan-header-subtitle">{subtitle}</p>)}
        </div>
        {/* With the date bar at the bottom, the phone's header keeps only the layout here. */}
        {dateBar && <div className="plan-header-layout-top">{layout}</div>}
        {onSearch && <button type="button" className="icon-button" onClick={onSearch}
          aria-label="Szukaj sali, prowadzącego lub przedmiotu" title="Sale, prowadzący, przedmioty, wolne sale">
          <Search size={19} aria-hidden="true" />
        </button>}
        {onAssistant && <button type="button" className="icon-button is-accent" onClick={onAssistant}
          aria-label="Otwórz AI chat" title="Zapytaj AI o plan">
          <Sparkles size={18} aria-hidden="true" />
        </button>}
      </div>

      <div className={`plan-header-nav ${dateBar ? "has-date-bar" : ""}`}>
        <button type="button" className="icon-button" onClick={nav.prev} disabled={!nav.canPrev}
          aria-label={isWeek ? "Poprzedni tydzień" : "Poprzedni dzień"} title={isWeek ? "Poprzedni tydzień" : "Poprzedni dzień"}>
          <ChevronLeft size={20} aria-hidden="true" />
        </button>
        <label className="plan-header-date">
          <span className="plan-header-date-label">{nav.label || (isWeek ? "Tydzień" : "Dzień")}</span>
          <ChevronDown size={14} aria-hidden="true" />
          <select value={String(selected ?? "")} onChange={event => choose(event.target.value)}
            aria-label={isWeek ? "Wybierz tydzień" : "Wybierz dzień"} disabled={!options.length}>
            {options.map(option => <option key={option.value} value={String(option.value)}>
              {option.label}{!isWeek && option.date ? ` ${option.date}` : ""}
            </option>)}
          </select>
        </label>
        <button type="button" className="icon-button" onClick={nav.next} disabled={!nav.canNext}
          aria-label={isWeek ? "Następny tydzień" : "Następny dzień"} title={isWeek ? "Następny tydzień" : "Następny dzień"}>
          <ChevronRight size={20} aria-hidden="true" />
        </button>
        {!nav.current && <button type="button" className="plan-header-today" onClick={nav.reset}
          aria-label={isWeek ? "Wróć do bieżącego tygodnia" : "Wróć do dzisiaj"}>Dziś</button>}
        {layout}
      </div>

      {term && <button type="button" className="plan-header-term" onClick={nextTerm.onOpen} style={{ "--kind": kindOf(term).color }}
        aria-label={`Najbliższy termin: ${kindOf(term).label}, ${term.subject || term.title}, ${countdown(term.date, today)}. Pokaż terminy`}>
        <span className="plan-header-term-kind">{kindOf(term).short}</span>
        <span className="plan-header-term-text">{term.subject || term.title}{term.subject && term.title && term.title !== term.subject ? ` · ${term.title}` : ""}</span>
        <span className="plan-header-term-when">{countdown(term.date, today)}</span>
        {nextTerm.more > 0 && <span className="plan-header-term-more">+{nextTerm.more}</span>}
        <ChevronRight size={16} aria-hidden="true" />
      </button>}
    </header>
  );
}

// Phone only: a thin bar above the tabs with the previous / next week (or day), under the thumb. A tap on the date
// goes back to today. Shown with the header's own arrows hidden on phones (see shell.css, .has-date-bar).
export function PlanDateBar({ viewMode, weekNavigation = {}, dayNavigation = {} }) {
  const isWeek = viewMode === "week";
  const nav = isWeek
    ? { prev: weekNavigation.onPrevWeek, next: weekNavigation.onNextWeek, reset: weekNavigation.onResetWeek,
      canPrev: weekNavigation.canGoPrevWeek, canNext: weekNavigation.canGoNextWeek, current: weekNavigation.isCurrentWeek, label: weekNavigation.viewedWeekRange }
    : { prev: dayNavigation.onPrevDay, next: dayNavigation.onNextDay, reset: dayNavigation.onResetDay,
      canPrev: dayNavigation.canGoPrevDay, canNext: dayNavigation.canGoNextDay, current: dayNavigation.isCurrentDay, label: dayNavigation.currentDayLabel };
  return (
    <nav className="plan-date-bar" aria-label={isWeek ? "Zmiana tygodnia" : "Zmiana dnia"}>
      <button type="button" onClick={nav.prev} disabled={!nav.canPrev} aria-label={isWeek ? "Poprzedni tydzień" : "Poprzedni dzień"}>
        <ChevronLeft size={22} aria-hidden="true" />
      </button>
      <button type="button" className="plan-date-bar-label" onClick={nav.reset} disabled={nav.current}
        aria-label={`${nav.label || ""}${nav.current ? (isWeek ? ", bieżący tydzień" : ", dzisiaj") : (isWeek ? ". Wróć do bieżącego tygodnia" : ". Wróć do dzisiaj")}`}>
        <span className={`plan-date-bar-dot ${nav.current ? "is-current" : ""}`} aria-hidden="true" />
        {nav.label}
        {!nav.current && <Undo2 size={15} className="plan-date-bar-today" aria-hidden="true" />}
      </button>
      <button type="button" onClick={nav.next} disabled={!nav.canNext} aria-label={isWeek ? "Następny tydzień" : "Następny dzień"}>
        <ChevronRight size={22} aria-hidden="true" />
      </button>
    </nav>
  );
}
