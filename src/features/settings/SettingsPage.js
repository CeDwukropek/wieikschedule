import { useCallback, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Download, LayoutGrid, ListChecks, NotebookPen,
  Palette, Plug, RotateCw, Users, Check, Bell, NotebookText, AlarmClock, KeyRound, HelpCircle } from "lucide-react";
import { selectExportEvents } from "../schedule/export/selectExportEvents";
import GroupFiltersPanel from "../schedule/components/GroupFiltersPanel";
import GroupSetManager from "../schedule/components/GroupSetManager";
import { exportICS } from "../schedule/export/exportICS";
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

// One on/off setting as a row with a switch.
function Switch({ title, detail, checked, onChange }) {
  return <label className="settings-row settings-switch">
    <span className="settings-row-text"><strong>{title}</strong>{detail && <small>{detail}</small>}</span>
    <input type="checkbox" role="switch" checked={checked} onChange={onChange} />
  </label>;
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
    widok: { title: "Widok planu", body: <div className="settings-list">
      <Switch title="Ukryj wykłady" detail="Na planie zostają ćwiczenia, laboratoria i projekty" checked={Boolean(hideLectures)} onChange={onToggleHideLectures} />
      <Switch title="Pokaż tylko moje grupy" detail="Wyłączone: cały plan kierunku, ze wszystkimi grupami" checked={!showAll} onChange={onToggleShowAll} />
      {onToggleAlwaysShowWeekend && <Switch title="Zawsze pokazuj weekend"
        detail="Inaczej sobota i niedziela pojawiają się tylko w tygodniach, w których coś się w nie dzieje"
        checked={Boolean(alwaysShowWeekend)} onChange={onToggleAlwaysShowWeekend} />}
      {onToggleDimPast && <Switch title="Przygaszaj minione zajęcia" detail="Zakończone zajęcia są bledsze"
        checked={Boolean(dimPast)} onChange={onToggleDimPast} />}
    </div> },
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
      remindersHint={entryReminders ? `Godziny przypomnień ustawisz w „${aiAvailable ? "Przypomnienia" : "Kolokwia i terminy"}”.` : ""} /> },
    // Integrations, each on its own page (no folding cards).
    asystent: aiAvailable && { title: "Asystent AI i kalendarz", body: <div className="integration-cards">
      {process.env.REACT_APP_PERSONAL_SCHEDULE === "true"
        ? <AiSettings calendar={calendar} onStatus={onIntegrationStatus} />
        : calendar && <IntegrationCard title="Kalendarz w Odysseusie"><CalendarSyncSettings {...calendar} /></IntegrationCard>}
    </div> },
    przypomnienia: aiAvailable && entryReminders && { title: "Przypomnienia", body: <section className="settings-card space-y-2">
      <p className="settings-hint">Trafiają do kalendarza w Odysseusie i do eksportu ICS.</p>
      <ReminderSettings {...entryReminders} />
    </section> },
    starosta: aiAvailable && onRedeemInvite && { title: "Rola starosty", body: <section className="settings-card space-y-2">
      <p className="settings-hint">Masz kod zaproszenia od starosty albo administratora? Wpisz go tutaj.</p>
      <RedeemInvite onRedeem={onRedeemInvite} />
    </section> },
    pomoc: { title: "Pomoc i FAQ", body: <FAQ /> },
    eksport: { title: "Eksport", body: <section className="settings-card space-y-2">
      <button type="button" onClick={handleExportICS} disabled={!personalReady} className="button-primary w-full">Eksportuj ICS</button>
      <p className="settings-hint">Plik do kalendarza Google, Apple lub Outlook, z kolokwiami i terminami.</p>
      {onExportPng && <button type="button" onClick={onExportPng} disabled={isScheduleLoading} className="button-secondary w-full">
        {isScheduleLoading ? "Ładowanie planu..." : "Eksport PNG"}</button>}
      {onExportPng && <p className="settings-hint">Obrazek z planem, który widzisz teraz (tydzień albo dzień).</p>}
    </section> },
  };
  const page = sub && (SUBPAGES[sub] || (sub === "integracje" && SUBPAGES.asystent)); // old address of the integrations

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

      {(SUBPAGES.terminy || SUBPAGES.powiadomienia || SUBPAGES.przypomnienia) && <h2 className={SECTION_TITLE}>Terminy</h2>}
      {(SUBPAGES.terminy || SUBPAGES.powiadomienia || SUBPAGES.przypomnienia) && <div className="settings-list">
        {SUBPAGES.terminy && <Row icon={ListChecks} title="Kolokwia i terminy" detail="Co widać w planie, przypomnienia" onClick={() => onSub("terminy")} />}
        {SUBPAGES.powiadomienia && <Row icon={Bell} title="Powiadomienia na telefon"
          detail={notifications.on ? "Włączone na tym urządzeniu" : "Przypomnienia o kolokwiach, zmiany od starosty"} onClick={() => onSub("powiadomienia")} />}
        {SUBPAGES.przypomnienia && <Row icon={AlarmClock} title="Przypomnienia"
          detail={remindedKinds ? `Ustawione dla ${remindedKinds} z ${Object.keys(KINDS).length} rodzajów` : "Bez przypomnień"} onClick={() => onSub("przypomnienia")} />}
      </div>}

      {SUBPAGES.asystent && <h2 className={SECTION_TITLE}>Integracje</h2>}
      {SUBPAGES.asystent && <div className="settings-list">
        <Row icon={Plug} title="Asystent AI i kalendarz" detail="Odysseus albo OpenAI z własnym kluczem"
          alert={integrationTone === "error" ? "Połączenie z Odysseusem nie działa" : undefined} onClick={() => onSub("asystent")} />
        {SUBPAGES.starosta && <Row icon={KeyRound} title="Rola starosty" detail="Masz kod zaproszenia?" onClick={() => onSub("starosta")} />}
      </div>}
      {/* The AI card reports a broken connection; kept mounted out of sight so that the row can show it. */}
      {aiAvailable && process.env.REACT_APP_PERSONAL_SCHEDULE === "true" && <div hidden><AiSettings calendar={calendar} onStatus={onIntegrationStatus} /></div>}

      <h2 className={SECTION_TITLE}>Inne</h2>
      <div className="settings-list">
        <Row icon={HelpCircle} title="Pomoc i FAQ" detail="Odpowiedzi na częste pytania" onClick={() => onSub("pomoc")} />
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
    </div>
  );
}
