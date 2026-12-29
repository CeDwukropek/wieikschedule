import { pathFor } from "./usePage";
import { CalendarDays, ListChecks, Search, Settings, Sparkles, Sun, UserX } from "lucide-react";

const ITEMS = [
  { page: "today", label: "Dziś", Icon: Sun },
  { page: "plan", label: "Plan", Icon: CalendarDays },
  { page: "terms", label: "Terminy", Icon: ListChecks },
  { page: "absences", label: "Nieobecności", Icon: UserX },
  { page: "settings", label: "Ustawienia", Icon: Settings },
];

// The sections: a tab bar at the bottom on phones, a side menu on wide screens (which also holds search and the
// assistant, as the phone's Plan header does).
export default function AppNav({ page, onGo, pages = ["today", "plan", "terms", "settings"], badges = {}, onSearch, onAssistant }) {
  const items = ITEMS.filter(item => pages.includes(item.page));
  return (
    <nav className="app-nav" aria-label="Sekcje aplikacji">
      <div className="app-nav-brand" aria-hidden="true">Plan <span>WIEiK</span></div>
      <ul className="app-nav-list">
        {items.map(({ page: target, label, Icon }) => {
          const badge = badges[target];
          return <li key={target}>
            <a href={pathFor(target)} className="app-nav-item" aria-current={page === target ? "page" : undefined}
              onClick={event => {
                if (event.metaKey || event.ctrlKey || event.shiftKey || event.button > 0) return;
                event.preventDefault(); onGo(target);
              }}>
              <span className="app-nav-icon"><Icon size={21} aria-hidden="true" />
                {badge?.count > 0 && <span className={`app-nav-badge ${badge.tone === "alert" ? "is-alert" : ""}`}
                  aria-label={badge.label}>{badge.count > 9 ? "9+" : badge.count}</span>}</span>
              <span className="app-nav-label">{label}</span>
            </a>
          </li>;
        })}
      </ul>
      <div className="app-nav-tools">
        {onSearch && <button type="button" className="app-nav-item" onClick={onSearch}>
          <span className="app-nav-icon"><Search size={20} aria-hidden="true" /></span><span className="app-nav-label">Szukaj</span>
        </button>}
        {onAssistant && <button type="button" className="app-nav-item is-accent" onClick={onAssistant}>
          <span className="app-nav-icon"><Sparkles size={19} aria-hidden="true" /></span><span className="app-nav-label">Asystent</span>
        </button>}
      </div>
    </nav>
  );
}
