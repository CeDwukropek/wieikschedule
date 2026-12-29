import { useEffect, useId, useRef, useState } from "react";
import { BookOpen, DoorOpen, MapPin, UserRound, X } from "lucide-react";
import { searchDirectory } from "../../features/browse/browseLogic";

const TABS = [
  { mode: "room", label: "Sale", list: "rooms", Icon: MapPin, placeholder: "Sala, np. A3" },
  { mode: "teacher", label: "Prowadzący", list: "teachers", Icon: UserRound, placeholder: "Nazwisko, np. Pawlik" },
  { mode: "subject", label: "Przedmioty", list: "subjects", Icon: BookOpen, placeholder: "Nazwa, np. Analiza" },
  { mode: "free", label: "Wolne sale", Icon: DoorOpen },
];
const SHOWN = 60;

// Search opened from the magnifier: a room's, an instructor's or a subject's plan, or the free rooms.
// The chosen plan opens on the Plan page (browse), with a banner that leads back to one's own plan.
export default function SearchSheet({ open, onClose, browse, onBrowse, directory, directoryError, currentPlan }) {
  const dialog = useRef(null), input = useRef(null);
  const titleId = useId(), listId = useId();
  const [mode, setMode] = useState("room");
  const [query, setQuery] = useState("");
  const [allPlans, setAllPlans] = useState(false);
  useEffect(() => {
    const node = dialog.current;
    if (!node) return undefined;
    if (open) {
      setMode(["room", "teacher", "subject", "free"].includes(browse?.mode) ? browse.mode : "room");
      setQuery(""); setAllPlans(false);
      if (typeof node.showModal === "function") { if (!node.open) node.showModal(); } else node.setAttribute("open", "");
    } else if (node.open && typeof node.close === "function") node.close();
    else node.removeAttribute?.("open");
    return undefined;
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (open && mode !== "free") input.current?.focus({ preventScroll: true }); }, [open, mode]);

  const tab = TABS.find(item => item.mode === mode);
  const onePlan = mode === "subject" && currentPlan && !allPlans ? currentPlan : null;
  const all = tab.list ? directory?.[tab.list] : null;
  const list = all && onePlan ? all.filter(entry => entry.plans?.includes(onePlan)) : all;
  const matches = list ? (query.trim() ? searchDirectory(list, query, SHOWN) : list.slice(0, SHOWN)) : [];
  const pick = entry => {
    onBrowse({ mode, key: entry.key, label: entry.label, ...(mode === "subject" ? { plan: onePlan } : {}) });
    onClose();
  };

  return (
    <dialog ref={dialog} className="sheet search-sheet" aria-labelledby={titleId} aria-modal="true"
      onCancel={event => { event.preventDefault(); onClose(); }}
      onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
      {open && <div className="sheet-content">
        <div className="sheet-grip" aria-hidden="true" />
        <header className="sheet-header">
          <h2 id={titleId}>Szukaj</h2>
          <button type="button" className="icon-button" aria-label="Zamknij wyszukiwanie" onClick={onClose}><X size={20} /></button>
        </header>
        <div className="search-tabs" role="tablist" aria-label="Czego szukasz">
          {TABS.map(({ mode: value, label, Icon }) => <button key={value} type="button" role="tab" aria-selected={mode === value}
            onClick={() => { setMode(value); setQuery(""); }}>
            <Icon size={15} aria-hidden="true" />{label}
          </button>)}
        </div>
        {mode === "free" ? <div className="search-free">
          <p>Sale bez zajęć w wybranym dniu i o wybranej porze, ze wszystkich planów.</p>
          <button type="button" className="button-primary" onClick={() => { onBrowse({ mode: "free" }); onClose(); }}>Pokaż wolne sale</button>
        </div> : <>
          <input ref={input} type="search" className="search-input" value={query} onChange={event => setQuery(event.target.value)}
            autoComplete="off" aria-label={`Szukaj: ${tab.label.toLowerCase()}`} aria-controls={listId} placeholder={tab.placeholder}
            onKeyDown={event => { if (event.key === "Enter" && matches[0]) { event.preventDefault(); pick(matches[0]); } }} />
          {mode === "subject" && currentPlan && <label className="browse-all-plans">
            <input type="checkbox" checked={allPlans} onChange={event => setAllPlans(event.target.checked)} />
            Szukaj we wszystkich planach
          </label>}
          <ul id={listId} className="search-results" aria-label="Wyniki">
            {!directory && !directoryError && <li className="search-hint" role="status">Wczytywanie listy…</li>}
            {directoryError && <li className="search-hint" role="alert">{directoryError}</li>}
            {list && !matches.length && <li className="search-hint">Brak wyników.</li>}
            {matches.map(entry => <li key={entry.key}>
              <button type="button" onClick={() => pick(entry)} aria-current={(browse?.mode === mode && browse?.key === entry.key) || undefined}>
                {entry.label}
              </button>
            </li>)}
          </ul>
        </>}
      </div>}
    </dialog>
  );
}
