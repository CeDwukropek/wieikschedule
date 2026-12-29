import { useCallback, useRef, useState } from "react";
import { Book, CalendarOff, CalendarRange, ChevronLeft, ChevronRight, Download, History, LayoutGrid, ListChecks, NotebookPen,
  Palette, Plug, RotateCw, Users, Check, Bell, NotebookText } from "lucide-react";
import { selectExportEvents } from "../schedule/export/selectExportEvents";
import GroupFiltersPanel from "../schedule/components/GroupFiltersPanel";
import GroupSetManager from "../schedule/components/GroupSetManager";
import { exportICS } from "../schedule/export/exportICS";
import { FilterToggle } from "./FilterToggle";
import ExternalGroupSelections from "../schedule/components/ExternalGroupSelections";
import GoogleSignInButton from "../auth/GoogleSignInButton";
import AiSettings from "./AiSettings";
import CalendarSyncSettings from "./CalendarSyncSettings";
import EntryFilter from "../plan-items/EntryFilter";
import RedeemInvite from "../plan-items/RedeemInvite";
import ReminderSettings from "../plan-items/ReminderSettings";
import NotificationSettings from "../notifications/NotificationSettings";
import SubjectColors from "./SubjectColors";
import SubjectNotes from "./SubjectNotes";
import IntegrationCard from "./IntegrationCard";
import FAQ from "../../app/FAQ";
import { KINDS } from "../plan-items/planItemLogic";

const SECTION_TITLE = "settings-group-title";

function Row({ icon: Icon, title, detail, onClick, badge, alert, children }) {
  return <button type="button" className="settings-row" onClick={onClick}>
    {Icon && <Icon size={18} aria-hidden="true" />}
    <span className="settings-row-text"><strong>{title}</strong>{detail && <small>{detail}</small>}</span>
    {badge}
    {alert && <span className="settings-tab-alert" aria-label={alert} title={alert} />}
    {children ?? <ChevronRight size={16} aria-hidden="true" />}
  </button>;
}

// Settings as a list of groups; each group opens as its own subpage (kept in the address, so "back" works).
export default function SettingsPage({ sub = "", onSub, scheduleState, groupSetState, viewState, filterState, exportState, onRefresh }) {
  const aiAvailable = process.env.REACT_APP_PERSONAL_SCHEDULE === "true" || process.env.REACT_APP_CALENDAR_SYNC === "true";
  // A broken Odysseus connection marks the integrations row.
  const [integrationTone, setIntegrationTone] = useState("idle");
  const onIntegrationStatus = useCallback(tone => setIntegrationTone(tone), []);
  const [refreshNotice, setRefreshNotice] = useState(null);
  const refreshing = useRef(false);
  const {
    timetableOptions = [], timetableOptionsMessage = "", timetableDataSourceLabel = "", currentSchedule, onScheduleChange,
    isScheduleLoading = false, isScheduleRefreshing = false,
  } = scheduleState || {};
  const {
    activeGroupSetId, activeGroupSetName, groupSetOptions, onGroupSetChange, onCreateGroupSet, onRenameActiveGroupSet,
    onDeleteActiveGroupSet, externalSelections = [], loadedTimetables = {}, onAddExternalSelection, onUpdateExternalSelection,
    onRemoveExternalSelection,
  } = groupSetState || {};
  const {
    hideLectures, onToggleHideLectures, showAll, onToggleShowAll, alwaysShowWeekend, onToggleAlwaysShowWeekend, dimPast,
    onToggleDimPast, subjectColors, subjectNotes, entryFilter, onRedeemInvite, entryReminders, myPlan, notifications,
  } = viewState || {};
  const { schedule, studentGroups, groupConfigs, onGroupChange } = filterState || {};
  const { addedEvents = [], personalReady = true, planItems = [], reminders = null, onExportPng } = exportState || {};

  const scheduleOptions = (timetableOptions.length > 0 ? timetableOptions
    : currentSchedule ? [{ id: currentSchedule, name: `${currentSchedule} (zapisany lokalnie)` }] : [])
    .filter(option => String(option.id || "").trim().toLowerCase() !== "all");
  const scheduleValue = scheduleOptions.some(option => option.id === currentSchedule) ? currentSchedule : "";

  const handleExportICS = () => exportICS(selectExportEvents({
    schedule, scheduleId: currentSchedule, groups: studentGroups, hideLectures, showAll,
    externalSelections, timetables: loadedTimetables, addedEvents,
  }), planItems, reminders || {});

  const refresh = async () => {
    if (refreshing.current || isScheduleLoading || isScheduleRefreshing || !onRefresh) return;
    refreshing.current = true;
    setRefreshNotice(null);
    try { await onRefresh(); setRefreshNotice({ kind: "success", text: "Plan jest aktualny" }); }
    catch (failure) { setRefreshNotice({ kind: "error", text: failure.message || "Nie udało się odświeżyć planu." }); }
    finally { refreshing.current = false; }
  };

  const groupsLabel = [currentSchedule, activeGroupSetName].filter(Boolean).join(" · ");
  const remindedKinds = entryReminders ? Object.keys(KINDS).filter(kind => entryReminders.reminders[kind]?.length).length : 0;
  const calendar = process.env.REACT_APP_CALENDAR_SYNC === "true" ? { currentSchedule, activeGroupSetId, groupSetOptions } : null;
  const entryHint = <p className="settings-hint">{showAll ? "Widać terminy wszystkich grup tego planu." : "Widać terminy Twoich grup. Terminy innych grup pokazuje widok całego planu (wyłącz „Pokaż tylko wybrane grupy”)."}</p>;

  const SUBPAGES = {
    plan: { title: "Plan i grupy", body: <>
      <section className="settings-card">
        <div className="settings-card-head">
          <label htmlFor="settings-schedule" className={SECTION_TITLE}>Plan zajęć</label>
          {timetableDataSourceLabel ? <span className="settings-source">{timetableDataSourceLabel}</span> : null}
        </div>
        <select id="settings-schedule" value={scheduleValue} onChange={event => onScheduleChange(event.target.value)}
          className="settings-select" disabled={isScheduleLoading || timetableOptions.length === 0}>
          {!scheduleOptions.length ? <option value="">Brak planów</option> : null}
          {scheduleOptions.map(option => <option key={option.id} value={option.id}>{option.name}</option>)}
        </select>
        {timetableOptionsMessage ? <p className="text-[11px] text-amber-300">{timetableOptionsMessage}</p> : null}
      </section>
      <section className="settings-card space-y-4">
        <h3 className={SECTION_TITLE}>Moje grupy</h3>
        <GroupSetManager activeGroupSetId={activeGroupSetId} activeGroupSetName={activeGroupSetName} groupSetOptions={groupSetOptions}
          onGroupSetChange={onGroupSetChange} onCreateGroupSet={onCreateGroupSet} onRenameActiveGroupSet={onRenameActiveGroupSet}
          onDeleteActiveGroupSet={onDeleteActiveGroupSet} />
        <GroupFiltersPanel groupConfigs={groupConfigs} studentGroups={studentGroups} onGroupChange={onGroupChange} />
        <ExternalGroupSelections currentSchedule={currentSchedule} timetableOptions={timetableOptions}
          externalSelections={externalSelections} loadedTimetables={loadedTimetables} onAddExternalSelection={onAddExternalSelection}
          onUpdateExternalSelection={onUpdateExternalSelection} onRemoveExternalSelection={onRemoveExternalSelection} />
      </section>
    </> },
    widok: { title: "Widok planu", body: <section className="settings-card space-y-3">
      <div className="flex flex-wrap gap-2">
        <FilterToggle pressed={hideLectures} onToggle={onToggleHideLectures} label="Ukryj wykłady" icon={<Book className="w-4 h-4" />} />
        <FilterToggle pressed={!showAll} onToggle={onToggleShowAll} label="Pokaż tylko wybrane grupy" icon={<CalendarOff className="w-4 h-4" />} />
        {onToggleAlwaysShowWeekend && <FilterToggle pressed={Boolean(alwaysShowWeekend)} onToggle={onToggleAlwaysShowWeekend}
          label="Zawsze pokazuj weekend" icon={<CalendarRange className="w-4 h-4" />} />}
        {onToggleDimPast && <FilterToggle pressed={Boolean(dimPast)} onToggle={onToggleDimPast}
          label="Przygaszaj to, co już minęło" icon={<History className="w-4 h-4" />} />}
      </div>
      <p className="settings-hint">Sobota i niedziela pojawiają się w tygodniach, w których coś się w nie dzieje{alwaysShowWeekend ? "; teraz zawsze" : ""}.{dimPast ? " Zakończone zajęcia są przygaszone." : ""}</p>
    </section> },
    kolory: subjectColors && { title: "Kolory przedmiotów", body: <section className="settings-card"><SubjectColors {...subjectColors} /></section> },
    notatki: subjectNotes && { title: "Notatki przedmiotów", body: <section className="settings-card"><SubjectNotes {...subjectNotes} /></section> },
    terminy: entryFilter && { title: "Kolokwia i terminy", body: <>
      <section className="settings-card space-y-2">
        <h3 className={SECTION_TITLE}>Co widać w planie</h3>
        <EntryFilter {...entryFilter} />
        {entryHint}
      </section>
      {!aiAvailable && entryReminders && <section className="settings-card space-y-2">
        <h3 className={SECTION_TITLE}>Przypomnienia</h3><ReminderSettings {...entryReminders} />
      </section>}
      {!aiAvailable && onRedeemInvite && <section className="settings-card space-y-2">
        <h3 className={SECTION_TITLE}>Rola starosty</h3><RedeemInvite onRedeem={onRedeemInvite} />
      </section>}
    </> },
    powiadomienia: notifications && { title: "Powiadomienia", body: <NotificationSettings {...notifications}
      remindersHint={entryReminders ? `Godziny przypomnień ustawisz w „${aiAvailable ? "Integracje" : "Kolokwia i terminy"}” → Przypomnienia.` : ""} /> },
    integracje: aiAvailable && { title: "Integracje", body: <div className="integration-cards">
      {process.env.REACT_APP_PERSONAL_SCHEDULE === "true"
        ? <AiSettings calendar={calendar} onStatus={onIntegrationStatus} />
        : calendar && <IntegrationCard title="Kalendarz w Odysseusie"><CalendarSyncSettings {...calendar} /></IntegrationCard>}
      {entryReminders && <IntegrationCard title="Przypomnienia" status={{ tone: "idle",
        text: remindedKinds ? `Ustawione dla ${remindedKinds} z ${Object.keys(KINDS).length} rodzajów` : "Bez przypomnień" }}>
        <p className="text-xs text-neutral-400">Trafiają do kalendarza w Odysseusie i do eksportu ICS.</p>
        <ReminderSettings {...entryReminders} />
      </IntegrationCard>}
      {onRedeemInvite && <IntegrationCard title="Rola starosty" status={{ tone: "idle", text: "Masz kod zaproszenia?" }}>
        <RedeemInvite onRedeem={onRedeemInvite} />
      </IntegrationCard>}
    </div> },
    eksport: { title: "Eksport", body: <section className="settings-card space-y-2">
      <button type="button" onClick={handleExportICS} disabled={!personalReady} className="button-primary w-full">Eksportuj ICS</button>
      <p className="settings-hint">Plik do kalendarza Google, Apple lub Outlook, z kolokwiami i terminami.</p>
      {onExportPng && <button type="button" onClick={onExportPng} disabled={isScheduleLoading} className="button-secondary w-full">
        {isScheduleLoading ? "Ładowanie planu..." : "Eksport PNG"}</button>}
      {onExportPng && <p className="settings-hint">Obrazek z planem, który widzisz teraz (tydzień albo dzień).</p>}
    </section> },
  };
  const page = sub && SUBPAGES[sub];

  if (page) return (
    <div className="page settings-page">
      {/* Keeps the AI card mounted (it reports the connection's state) while another group is open. */}
      <header className="page-header">
        <button type="button" className="icon-button" onClick={() => onSub("")} aria-label="Wróć do ustawień"><ChevronLeft size={20} /></button>
        <h1>{page.title}</h1>
      </header>
      <div className="settings-subpage">{page.body}</div>
    </div>
  );

  const busy = isScheduleLoading || isScheduleRefreshing;
  return (
    <div className="page settings-page">
      <header className="page-header"><h1>Ustawienia</h1></header>
      <section className="settings-card settings-account"><GoogleSignInButton /></section>

      {myPlan && <div className="settings-list">
        <Row icon={NotebookPen} title="Moje zmiany w planie" detail="Przeniesione, odwołane i dopisane zajęcia, widzisz je tylko Ty"
          onClick={myPlan.onOpen}
          badge={<>{myPlan.count > 0 && <span className="plan-panel-count">{myPlan.count}</span>}
            {myPlan.proposals > 0 && <span className="plan-panel-count plan-panel-count-attention">{myPlan.proposals} do zatwierdzenia</span>}</>} />
      </div>}

      <h2 className={SECTION_TITLE}>Plan</h2>
      <div className="settings-list">
        <Row icon={Users} title="Plan i grupy" detail={groupsLabel || "Wybierz plan i swoje grupy"} onClick={() => onSub("plan")} />
        <Row icon={LayoutGrid} title="Widok planu" detail="Wykłady, grupy, weekend, minione zajęcia" onClick={() => onSub("widok")} />
        {SUBPAGES.kolory && <Row icon={Palette} title="Kolory przedmiotów" onClick={() => onSub("kolory")} />}
        {SUBPAGES.notatki && <Row icon={NotebookText} title="Notatki przedmiotów"
          detail={subjectNotes.assistant?.use ? "Asystent czyta Twoje notatki" : "Folder w Odysseusie albo link"} onClick={() => onSub("notatki")} />}
      </div>

      {(SUBPAGES.terminy || SUBPAGES.integracje || SUBPAGES.powiadomienia) && <h2 className={SECTION_TITLE}>Terminy i integracje</h2>}
      {(SUBPAGES.terminy || SUBPAGES.integracje || SUBPAGES.powiadomienia) && <div className="settings-list">
        {SUBPAGES.terminy && <Row icon={ListChecks} title="Kolokwia i terminy" detail="Co widać w planie, przypomnienia" onClick={() => onSub("terminy")} />}
        {SUBPAGES.powiadomienia && <Row icon={Bell} title="Powiadomienia na telefon"
          detail={notifications.on ? "Włączone na tym urządzeniu" : "Przypomnienia o kolokwiach, zmiany od starosty"} onClick={() => onSub("powiadomienia")} />}
        {SUBPAGES.integracje && <Row icon={Plug} title="Integracje" detail="Asystent AI, kalendarz, przypomnienia, rola starosty"
          alert={integrationTone === "error" ? "Połączenie z Odysseusem nie działa" : undefined} onClick={() => onSub("integracje")} />}
      </div>}
      {/* The AI card reports a broken connection; kept mounted out of sight so that the row can show it. */}
      {aiAvailable && process.env.REACT_APP_PERSONAL_SCHEDULE === "true" && <div hidden><AiSettings calendar={calendar} onStatus={onIntegrationStatus} /></div>}

      <h2 className={SECTION_TITLE}>Inne</h2>
      <div className="settings-list">
        <Row icon={Download} title="Eksport" detail="ICS do kalendarza, PNG z planem" onClick={() => onSub("eksport")} />
        <Row icon={RotateCw} title={busy ? "Odświeżanie planu…" : "Odśwież plan"} detail="Pobierz najnowszą wersję z uczelni"
          onClick={refresh}>
          {busy ? <RotateCw size={16} className="dock-spin" aria-hidden="true" /> : <span />}
        </Row>
      </div>
      <p className="settings-notice" role="status" aria-live="polite">
        {refreshNotice && <span className={refreshNotice.kind === "error" ? "is-error" : ""}>
          {refreshNotice.kind === "success" && <Check size={14} aria-hidden="true" />}{refreshNotice.text}</span>}
      </p>
      <FAQ />
    </div>
  );
}
