import { lazy, Suspense, useEffect, useId, useRef, useState } from "react";
import { flushSync } from "react-dom";
import {
  Menu,
  RotateCw,
  Check,
  LoaderCircle,
  Calendar,
  List,
  ChevronLeft,
  ChevronRight,
  Sparkles,
  SendHorizontal,
  ChevronUp,
  ChevronDown,
} from "lucide-react";
import "./FloatingMenu.css";
import { useChatbot } from "../../features/chat/useChatbot";
import DateSelectionPanel from "./DateSelectionPanel";
import BrowsePanel, { browseIcon } from "../../features/browse/BrowsePanel";
import DockActions from "./DockActions";
import { BROWSE_MODES } from "../../features/browse/browseLogic";
import { ReactComponent as RoundedCorner } from "./RoundedCorner.svg";
import { useLoadWhenIdle } from "../../lib/useLoadWhenIdle";

// Settings (with the PNG and ICS export) and the chat (with Markdown) are not needed for the first view of the plan,
// so they come in their own files: loaded once the page is idle, or at once when opened first.
const SettingsPanel = lazy(() => import("../../features/settings/SettingsPanel"));
const ChatPanel = lazy(() => import("../../features/chat/ChatPanel"));

const CHAT_HEIGHT_KEY = "wieik:chat-height";
const MIN_CHAT_HEIGHT = 200;

export default function FloatingMenu({
  panelState,
  viewState,
  groupState,
  weekNavigation,
  weekSelection,
  daySelection,
  dayNavigation,
  scheduleState,
  exportState,
  chatState,
  browseState,
  actionsState,
}) {
  const { open: isSettingsOpen, setOpen: setIsSettingsOpen } = panelState || {};
  const [selectionOpen, setSelectionOpen] = useState(false);
  const [browseOpen, setBrowseOpen] = useState(false);
  const { browse = { mode: "mine" }, onBrowse, directory, directoryError, onWantDirectory, currentPlan } = browseState || {};
  const {
    viewMode,
    setViewMode,
    hideLectures,
    setHideLectures,
    showAll,
    setShowAll,
    alwaysShowWeekend,
    setAlwaysShowWeekend,
    entriesOn,
    entryScope,
    setEntryScope,
    hiddenKinds,
    setHiddenKinds,
    subjectColors,
    setSubjectColors,
    subjectNames,
    dimPast,
    setDimPast,
    onRedeemInvite,
    entryReminders,
    myPlan,
  } = viewState || {};
  const {
    studentGroups,
    groupConfigs = [],
    handleGroupChange,
  } = groupState || {};
  const {
    onPrevWeek,
    onResetWeek,
    onNextWeek,
    viewedWeekRange,
    isCurrentWeek,
    canGoPrevWeek,
    canGoNextWeek,
  } = weekNavigation || {};
  const {
    options: weekOptions = [],
    selection: weekSelectionValue,
    onChange: onWeekChange,
  } = weekSelection || {};
  const { options = [], selection, onChange } = daySelection || {};
  const {
    onPrevDay,
    onResetDay,
    onNextDay,
    currentDayLabel,
    isCurrentDay,
    canGoPrevDay,
    canGoNextDay,
  } = dayNavigation || {};
  const {
    schedule,
    timetableOptions = [],
    timetableOptionsMessage = "",
    timetableDataSourceLabel = "",
    currentSchedule,
    isScheduleLoading = false,
    isScheduleRefreshing = false,
    onRefreshSchedule,
    activeGroupSetId,
    activeGroupSetName,
    groupSetOptions = [],
    onGroupSetChange,
    onCreateGroupSet,
    onRenameActiveGroupSet,
    onDeleteActiveGroupSet,
    externalSelections = [],
    loadedTimetables = {},
    onAddExternalSelection,
    onUpdateExternalSelection,
    onRemoveExternalSelection,
    onScheduleChange,
  } = scheduleState || {};
  const { exportRef } = exportState || {};
  const {
    enabled: isAiChatEnabled = false,
    scheduleName,
    selectedGroups,
    externalSelections: agentExternalSelections,
    onMyPlanChanged,
    onOptimisticAdd,
    onOptimisticAddConfirmed,
    onOptimisticAddFailed,
    onProposal,
    entriesEnabled = false,
    onConfirmEntries,
    onConfirmGroupChanges,
    onDrafts,
  } = chatState || {};

  const [isChatMode, setIsChatMode] = useState(false);
  const [isChatWindowOpen, setIsChatWindowOpen] = useState(true);
  const [keyboardOffset, setKeyboardOffset] = useState(0);
  const [refreshNotice, setRefreshNotice] = useState(null);
  const dockRef = useRef(null);
  const inputRef = useRef(null);
  const dateButtonRef = useRef(null);
  const browseButtonRef = useRef(null);
  const backButtonRef = useRef(null);
  const composerId = useId();
  const refreshPendingRef = useRef(false);

  // Chat size: "Powiększ" (about 70% of the screen, the whole screen on phones) or a height dragged by hand,
  // remembered in this browser.
  const [chatLarge, setChatLarge] = useState(false);
  const [chatHeight, setChatHeight] = useState(() => {
    try { const value = Number(localStorage.getItem(CHAT_HEIGHT_KEY)); return value >= MIN_CHAT_HEIGHT ? value : null; } catch { return null; }
  });
  const startChatResize = (event) => {
    const popup = event.currentTarget.closest(".dock-history-popup");
    if (!popup || event.button > 0) return;
    event.preventDefault();
    const startY = event.clientY, startHeight = popup.getBoundingClientRect().height;
    let height = startHeight;
    const move = (moveEvent) => {
      height = Math.round(Math.min(Math.max(startHeight + startY - moveEvent.clientY, MIN_CHAT_HEIGHT), window.innerHeight - 150));
      setChatLarge(false);
      setChatHeight(height);
    };
    const end = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      try { localStorage.setItem(CHAT_HEIGHT_KEY, String(height)); } catch { /* the height is kept for this visit only */ }
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
  };

  const dayActiveRef = useRef(null);
  const weekActiveRef = useRef(null);

  const {
    input,
    setInput,
    messages,
    status,
    error,
    canSend,
    sendMessage,
    resetError,
    clearConversation,
    addSlotToMyPlan,
    addingEventId,
    addedEventIds,
    slotErrors,
  } = useChatbot({
    scheduleName,
    selectedGroups,
    externalSelections: agentExternalSelections,
    onMyPlanChanged,
    onOptimisticAdd,
    onOptimisticAddConfirmed,
    onOptimisticAddFailed,
    onProposal,
  });

  // A preview with several entries is easier to check in a larger chat.
  const lastPreview = messages[messages.length - 1]?.payload?.proposals?.find((proposal) => proposal.type === "plan_items");
  useEffect(() => {
    if (lastPreview?.items?.length > 1) setChatLarge(true);
  }, [lastPreview?.id, lastPreview?.items?.length]);

  const isWeek = viewMode === "week";
  const BrowseIcon = browseIcon(browse, isWeek);
  const label = isWeek ? viewedWeekRange : currentDayLabel;

  const handlePrev = isWeek ? onPrevWeek : onPrevDay;
  const handleReset = isWeek ? onResetWeek : onResetDay;
  const handleNext = isWeek ? onNextWeek : onNextDay;

  const canGoPrev = isWeek ? canGoPrevWeek : canGoPrevDay;
  const canGoNext = isWeek ? canGoNextWeek : canGoNextDay;
  const isCurrent = isWeek ? isCurrentWeek : isCurrentDay;

  const todayJsDay = new Date().getDay();
  const mondayFirstTodayIndex = (todayJsDay + 6) % 7;
  const currentDayValue =
    mondayFirstTodayIndex >= 0 && mondayFirstTodayIndex <= 4
      ? `0:${mondayFirstTodayIndex}`
      : null;

  useEffect(() => {
    if (!isChatMode) {
      setKeyboardOffset(0);
      return;
    }

    const viewport = window.visualViewport;
    if (!viewport) return;

    const updateOffset = () => {
      const offset = Math.max(
        0,
        window.innerHeight - viewport.height - viewport.offsetTop,
      );
      setKeyboardOffset(offset);
    };

    updateOffset();
    viewport.addEventListener("resize", updateOffset);
    viewport.addEventListener("scroll", updateOffset);

    return () => {
      viewport.removeEventListener("resize", updateOffset);
      viewport.removeEventListener("scroll", updateOffset);
    };
  }, [isChatMode]);

  useEffect(() => {
    if (messages.length > 0) {
      setIsChatWindowOpen(true);
    }
  }, [messages.length]);

  useEffect(() => {
    if (!selectionOpen) return;
    const active = isWeek ? weekActiveRef.current : dayActiveRef.current;
    const frame = requestAnimationFrame(() => {
      active?.scrollIntoView({ block: "nearest" });
      active?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [selectionOpen, isWeek]);

  useEffect(() => {
    if (!selectionOpen && !isChatMode) return;
    const handlePointer = (event) => {
      if (!dockRef.current?.contains(event.target)) {
        setSelectionOpen(false);
      }
    };
    const handleKey = (event) => {
      if (event.key !== "Escape") return;
      if (selectionOpen) {
        setSelectionOpen(false);
        dateButtonRef.current?.focus();
      } else if (isChatWindowOpen) {
        setIsChatWindowOpen(false);
        dateButtonRef.current?.focus();
      } else {
        flushSync(() => setIsChatMode(false));
        backButtonRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", handlePointer);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("pointerdown", handlePointer);
      document.removeEventListener("keydown", handleKey);
    };
  }, [selectionOpen, isChatMode, isChatWindowOpen]);

  // The browse panel closes like the date list: outside the dock or with Escape.
  useEffect(() => {
    if (!browseOpen) return;
    const handlePointer = (event) => { if (!dockRef.current?.contains(event.target)) setBrowseOpen(false); };
    const handleKey = (event) => {
      if (event.key !== "Escape") return;
      setBrowseOpen(false);
      browseButtonRef.current?.focus();
    };
    document.addEventListener("pointerdown", handlePointer);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("pointerdown", handlePointer);
      document.removeEventListener("keydown", handleKey);
    };
  }, [browseOpen]);

  useEffect(() => {
    if (!refreshNotice) return;
    const timer = setTimeout(() => setRefreshNotice(null), 5000);
    return () => clearTimeout(timer);
  }, [refreshNotice]);

  useEffect(() => {
    if (!isChatMode) return;
    setSelectionOpen(false);
    setBrowseOpen(false);
  }, [isChatMode]);

  useEffect(() => {
    if (isAiChatEnabled) return;
    setIsChatMode(false);
    setIsChatWindowOpen(false);
  }, [isAiChatEnabled]);

  const handleChatSend = async () => {
    if (!canSend) return;
    setIsChatWindowOpen(true);
    await sendMessage();
  };

  const handleRefresh = async () => {
    if (refreshPendingRef.current || isScheduleLoading || isScheduleRefreshing) return;
    refreshPendingRef.current = true;
    setRefreshNotice(null);
    try {
      await onRefreshSchedule?.();
      setRefreshNotice({ kind: "success", text: "Plan jest aktualny" });
    } catch (refreshError) {
      setRefreshNotice({ kind: "error", text: refreshError.message || "Nie udało się odświeżyć planu." });
    } finally {
      refreshPendingRef.current = false;
    }
  };

  const closeSelection = () => {
    setSelectionOpen(false);
    dateButtonRef.current?.focus();
  };
  const chatActive = isAiChatEnabled && isChatMode;
  const settingsLoaded = useLoadWhenIdle(isSettingsOpen);
  const chatLoaded = useLoadWhenIdle(chatActive);
  const historyExpanded = chatActive && isChatWindowOpen;
  const closeChat = () => {
    flushSync(() => setIsChatMode(false));
    // The right action can be disabled while it is the send button.
    backButtonRef.current?.focus();
  };
  const busy = status === "sending" || status === "waiting";
  const refreshing = isScheduleLoading || isScheduleRefreshing;
  const resetLabel = isWeek ? "Wróć do bieżącego tygodnia" : "Wróć do dzisiaj";
  const dateLabel = isWeek ? "Wybierz tydzień" : "Wybierz dzień";

  return (
    <div>
      <div
        ref={dockRef}
        className={`schedule-dock ${chatActive ? "is-chat" : ""} ${historyExpanded ? "is-expanded" : ""} ${!isAiChatEnabled ? "without-ai" : ""} ${chatLarge && chatActive ? "is-large" : ""}`}
        style={{ "--keyboard-offset": `${keyboardOffset}px`, zIndex: isSettingsOpen ? 30 : 200,
          ...(chatHeight && !chatLarge ? { "--dock-history-height": `min(${chatHeight}px, max(0px, calc(100dvh - var(--keyboard-offset, 0px) - 150px)))` } : {}) }}
        inert={isSettingsOpen ? true : undefined}
      >
        <div className="dock-notice" role="status" aria-live="polite">
          {refreshNotice && !chatActive && (
            <span className={`dock-notice-content ${refreshNotice.kind === "error" ? "is-error" : ""}`}>
              {refreshNotice.kind === "success" && <Check size={15} aria-hidden="true" />}
              {refreshNotice.text}
            </span>
          )}
        </div>

        <nav className="dock-navigation" aria-label="Nawigacja planu">
          <button
            ref={backButtonRef}
            type="button"
            className="dock-button dock-island dock-left-action"
            onClick={chatActive ? closeChat : handleRefresh}
            disabled={!chatActive && (refreshing || !currentSchedule || !onRefreshSchedule)}
            aria-label={chatActive ? "Wróć do nawigacji planu" : refreshing ? "Odświeżanie planu" : "Odśwież plan"}
            title={chatActive ? "Wróć do planu" : "Pobierz aktualny plan"}
            aria-busy={!chatActive && refreshing}
          >
            <span className="dock-icon dock-icon-default" aria-hidden="true">
              <RotateCw size={20} className={refreshing ? "dock-spin" : ""} />
            </span>
            <span className="dock-icon dock-icon-chat" aria-hidden="true">
              <ChevronRight size={23} />
            </span>
          </button>

          <div className="dock-center dock-island">
            <div className="dock-center-buttons" inert={chatActive ? true : undefined} aria-hidden={chatActive}>
              {onBrowse ? <button ref={browseButtonRef} type="button" className={`dock-button dock-edge-button ${browse.mode !== "mine" ? "is-browsing" : ""}`}
                onClick={() => { setSelectionOpen(false); onWantDirectory?.(); setBrowseOpen(prev => !prev); }}
                aria-expanded={browseOpen} aria-controls="dock-browse-options"
                aria-label={`Co oglądasz: ${BROWSE_MODES[browse.mode]}${browse.label ? ` ${browse.label}` : ""}, ${isWeek ? "tydzień" : "dzień"}`}
                title="Tydzień lub dzień; mój plan, prowadzący, sala, wolne sale">
                <BrowseIcon size={19} aria-hidden="true" />
              </button> : <button type="button" className="dock-button dock-edge-button"
                onClick={() => setViewMode(isWeek ? "day" : "week")}
                aria-label={isWeek ? "Przełącz na widok dnia" : "Przełącz na widok tygodnia"}
                title={isWeek ? "Widok dnia" : "Widok tygodnia"}>
                {isWeek ? <Calendar size={19} aria-hidden="true" /> : <List size={19} aria-hidden="true" />}
              </button>}
              <button type="button" className="dock-button" onClick={handlePrev} disabled={!canGoPrev}
                aria-label={isWeek ? "Poprzedni tydzień" : "Poprzedni dzień"} title={isWeek ? "Poprzedni tydzień" : "Poprzedni dzień"}>
                <ChevronLeft size={22} aria-hidden="true" />
              </button>
              <button type="button" className="dock-button" onClick={handleReset}
                aria-label={resetLabel} title={isCurrent ? (isWeek ? "Bieżący tydzień" : "Dzisiaj") : resetLabel}>
                <span className={`dock-today-dot ${isCurrent ? "is-current" : ""}`} />
              </button>
              <button type="button" className="dock-button" onClick={handleNext} disabled={!canGoNext}
                aria-label={isWeek ? "Następny tydzień" : "Następny dzień"} title={isWeek ? "Następny tydzień" : "Następny dzień"}>
                <ChevronRight size={22} aria-hidden="true" />
              </button>
              <button type="button" className="dock-button dock-edge-button" aria-label="Otwórz menu" title="Menu i ustawienia"
                aria-expanded={isSettingsOpen} aria-controls="schedule-settings-panel"
                onClick={() => { setSelectionOpen(false); setBrowseOpen(false); setIsSettingsOpen(true); }}>
                <Menu size={20} aria-hidden="true" />
              </button>
            </div>

            {isAiChatEnabled && (
              <form id={composerId} className="dock-composer"
                inert={!chatActive ? true : undefined} aria-hidden={!chatActive}
                onSubmit={(event) => { event.preventDefault(); handleChatSend(); }}>
                <input ref={inputRef} value={input} aria-label="Wiadomość do AI" placeholder="Zapytaj o swój plan…"
                  onChange={(event) => { if (status === "error") resetError(); setInput(event.target.value); }}
                  onKeyDown={(event) => { if (event.key === "Enter" && event.nativeEvent.isComposing) event.preventDefault(); }}
                  autoComplete="off" />
              </form>
            )}
          </div>

          {isAiChatEnabled && (
            <button type={chatActive ? "submit" : "button"}
              form={chatActive ? composerId : undefined}
              className="dock-button dock-island dock-right-action"
              aria-label={chatActive ? "Wyślij wiadomość" : "Otwórz AI chat"}
              title={chatActive ? "Wyślij wiadomość" : "Zapytaj AI o plan"}
              disabled={chatActive && !canSend}
              onClick={(event) => {
                if (chatActive) return;
                // Keep the opening click from submitting the newly connected form.
                event.preventDefault();
                flushSync(() => {
                  setSelectionOpen(false);
                  setIsChatWindowOpen(true);
                  setIsChatMode(true);
                });
                inputRef.current?.focus({ preventScroll: true });
              }}>
              <span className="dock-accent">
                <span className="dock-icon dock-icon-default" aria-hidden="true"><Sparkles size={19} /></span>
                <span className="dock-icon dock-icon-chat" aria-hidden="true">
                  {busy ? <LoaderCircle size={19} className="dock-spin" /> : <SendHorizontal size={19} />}
                </span>
              </span>
            </button>
          )}
        </nav>

        <DockActions actions={actionsState} hidden={chatActive} />

        <div className="dock-popover">
          <div className="dock-cap">
            <RoundedCorner className="dock-cap-corner dock-cap-corner-left" aria-hidden="true" />
            <RoundedCorner className="dock-cap-corner dock-cap-corner-right" aria-hidden="true" />
            <button
              ref={dateButtonRef}
              type="button"
              className="dock-tab"
              onClick={() => {
                if (chatActive) setIsChatWindowOpen((prev) => !prev);
                else { setBrowseOpen(false); setSelectionOpen((prev) => !prev); }
              }}
              aria-label={chatActive ? (isChatWindowOpen ? "Zwiń chat" : "Rozwiń chat") : `${dateLabel}: ${label || ""}`}
              aria-expanded={chatActive ? isChatWindowOpen : selectionOpen}
              aria-controls={chatActive ? "dock-chat-history" : "dock-date-options"}
              title={chatActive ? (isChatWindowOpen ? "Zwiń rozmowę" : "Pokaż rozmowę") : dateLabel}
            >
              <span className="dock-cap-date" aria-hidden="true">
                <span>{label}</span>
                <ChevronDown size={12} className={selectionOpen ? "is-rotated" : ""} />
              </span>
              <ChevronUp size={23} className={`dock-cap-chevron ${historyExpanded ? "is-rotated" : ""}`} aria-hidden="true" />
            </button>
          </div>

          <DateSelectionPanel
            open={selectionOpen && !chatActive}
            isWeek={isWeek}
            options={options}
            selection={selection}
            onChange={onChange}
            currentDayValue={currentDayValue}
            dayActiveRef={dayActiveRef}
            weekOptions={weekOptions}
            weekSelectionValue={weekSelectionValue}
            onWeekChange={onWeekChange}
            weekActiveRef={weekActiveRef}
            onClose={closeSelection}
          />

          {onBrowse && <BrowsePanel
            open={browseOpen && !chatActive}
            isWeek={isWeek}
            onLayout={setViewMode}
            browse={browse}
            onBrowse={onBrowse}
            directory={directory}
            directoryError={directoryError}
            currentPlan={currentPlan}
            onClose={() => setBrowseOpen(false)}
          />}

          {isAiChatEnabled && (
            <div className="dock-history-popup"
              inert={!historyExpanded ? true : undefined} aria-hidden={!historyExpanded}>
              {chatLoaded && <Suspense fallback={null}><ChatPanel
                isChatMode={chatActive}
                isChatWindowOpen={isChatWindowOpen}
                scheduleName={scheduleName}
                status={status}
                clearConversation={clearConversation}
                error={error}
                resetError={resetError}
                messages={messages}
                onAddSlot={addSlotToMyPlan}
                addingEventId={addingEventId}
                addedEventIds={addedEventIds}
                slotErrors={slotErrors}
                onConfirmEntries={entriesEnabled ? onConfirmEntries : undefined}
                onConfirmGroupChanges={onConfirmGroupChanges}
                onDrafts={onDrafts}
                large={chatLarge}
                onToggleLarge={() => setChatLarge((previous) => !previous)}
                onResizeStart={startChatResize}
              /></Suspense>}
            </div>
          )}
        </div>

        {isAiChatEnabled && (
          <div className="dock-history-bridge" aria-hidden="true">
            <RoundedCorner className="dock-history-corner" />
          </div>
        )}

      </div>

      {settingsLoaded && <Suspense fallback={null}><SettingsPanel
        panelState={{
          isOpen: isSettingsOpen,
          onToggle: () => setIsSettingsOpen(false),
          mobileFloatingClose: true,
        }}
        scheduleState={{
          timetableOptions,
          timetableOptionsMessage,
          timetableDataSourceLabel,
          currentSchedule,
          onScheduleChange,
          isScheduleLoading,
        }}
        groupSetState={{
          activeGroupSetId,
          activeGroupSetName,
          groupSetOptions,
          onGroupSetChange,
          onCreateGroupSet,
          onRenameActiveGroupSet,
          onDeleteActiveGroupSet,
          externalSelections,
          loadedTimetables,
          onAddExternalSelection,
          onUpdateExternalSelection,
          onRemoveExternalSelection,
        }}
        viewState={{
          viewMode,
          onViewModeToggle: () =>
            setViewMode((prev) => (prev === "week" ? "day" : "week")),
          hideLectures,
          onToggleHideLectures: () => setHideLectures((prev) => !prev),
          showAll,
          onToggleShowAll: () => setShowAll((prev) => !prev),
          alwaysShowWeekend,
          onToggleAlwaysShowWeekend: () => setAlwaysShowWeekend((prev) => !prev),
          dimPast,
          onToggleDimPast: setDimPast && (() => setDimPast((prev) => !prev)),
          subjectColors: setSubjectColors ? {
            names: subjectNames || [],
            chosen: subjectColors || {},
            onChoose: (name, color) => setSubjectColors((prev) => {
              const { [name]: _previous, ...rest } = prev || {};
              return color ? { ...rest, [name]: color } : rest;
            }),
          } : undefined,
          entryFilter: entriesOn ? {
            scope: entryScope,
            hiddenKinds,
            onScope: setEntryScope,
            onToggleKind: (kind) => setHiddenKinds((prev) => prev.includes(kind) ? prev.filter((value) => value !== kind) : [...prev, kind]),
          } : undefined,
          onRedeemInvite,
          entryReminders,
          myPlan: myPlan && { ...myPlan, onOpen: () => { setIsSettingsOpen(false); myPlan.onOpen(); } },
        }}
        filterState={{
          schedule,
          studentGroups,
          groupConfigs,
          onGroupChange: handleGroupChange,
        }}
        exportState={{
          ...exportState,
          exportRef,
          viewedWeekRange,
          selection,
          combinedOptions: options,
        }}
      /></Suspense>}
    </div>
  );
}
