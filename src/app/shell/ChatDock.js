import { Suspense, useEffect, useId, useRef, useState } from "react";
import { ChevronRight, ChevronUp, LoaderCircle, SendHorizontal } from "lucide-react";
import "./ChatDock.css";
import { useChatbot } from "../../features/chat/useChatbot";
import { ReactComponent as RoundedCorner } from "./RoundedCorner.svg";
import { useLoadWhenIdle } from "../../lib/useLoadWhenIdle";
import { lazyWithReload } from "../../lib/lazyWithReload";

// The chat (with Markdown) is not needed for the first view of the plan: loaded once the page is idle, or when opened.
const ChatPanel = lazyWithReload(() => import("../../features/chat/ChatPanel"));

const CHAT_HEIGHT_KEY = "wieik:chat-height";
const MIN_CHAT_HEIGHT = 200;

// The AI assistant: opened from the Plan header (or the side menu on a computer), it takes the bottom of the screen
// with the conversation above the message field. "Wróć" closes it; the conversation stays for the visit.
export default function ChatDock({ open, onClose, chatState, prompt, onPromptUsed }) {
  const {
    scheduleName,
    selectedGroups,
    externalSelections,
    notes,
    onMyPlanChanged,
    onOptimisticAdd,
    onOptimisticAddConfirmed,
    onOptimisticAddFailed,
    onProposal,
    entriesEnabled = false,
    onConfirmEntries,
    onConfirmGroupChanges,
    onConfirmAbsences,
    onDrafts,
  } = chatState || {};
  const [isChatWindowOpen, setIsChatWindowOpen] = useState(true);
  const [keyboardOffset, setKeyboardOffset] = useState(0);
  const inputRef = useRef(null);
  const backButtonRef = useRef(null);
  const composerId = useId();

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

  const {
    input, setInput, messages, status, error, canSend, sendMessage, resetError, clearConversation,
    addSlotToMyPlan, addingEventId, addedEventIds, slotErrors,
  } = useChatbot({
    scheduleName,
    selectedGroups,
    externalSelections,
    notes,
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

  useEffect(() => {
    if (!open) { setKeyboardOffset(0); return undefined; }
    setIsChatWindowOpen(true);
    inputRef.current?.focus({ preventScroll: true });
    const viewport = window.visualViewport;
    if (!viewport) return undefined;
    const updateOffset = () => setKeyboardOffset(Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop));
    updateOffset();
    viewport.addEventListener("resize", updateOffset);
    viewport.addEventListener("scroll", updateOffset);
    return () => {
      viewport.removeEventListener("resize", updateOffset);
      viewport.removeEventListener("scroll", updateOffset);
    };
  }, [open]);

  useEffect(() => { if (messages.length > 0) setIsChatWindowOpen(true); }, [messages.length]);
  // A question prepared elsewhere (e.g. "find me a makeup") lands in the field, ready to send or change.
  useEffect(() => {
    if (!open || !prompt) return;
    setInput(prompt);
    onPromptUsed?.();
  }, [open, prompt, setInput, onPromptUsed]);

  useEffect(() => {
    if (!open) return undefined;
    const handleKey = (event) => {
      if (event.key !== "Escape") return;
      if (isChatWindowOpen) setIsChatWindowOpen(false);
      else onClose();
    };
    document.addEventListener("keydown", handleKey);
    return () => document.removeEventListener("keydown", handleKey);
  }, [open, isChatWindowOpen, onClose]);

  const chatLoaded = useLoadWhenIdle(open);
  const historyExpanded = open && isChatWindowOpen;
  const busy = status === "sending" || status === "waiting";
  const send = async () => {
    if (!canSend) return;
    setIsChatWindowOpen(true);
    await sendMessage();
  };

  return (
    <div
      className={`schedule-dock chat-dock is-chat ${open ? "is-open" : ""} ${historyExpanded ? "is-expanded" : ""} ${chatLarge && open ? "is-large" : ""}`}
      style={{ "--keyboard-offset": `${keyboardOffset}px`,
        ...(chatHeight && !chatLarge ? { "--dock-history-height": `min(${chatHeight}px, max(0px, calc(100dvh - var(--keyboard-offset, 0px) - 150px)))` } : {}) }}
      inert={!open ? true : undefined}
      aria-hidden={!open}
    >
      <nav className="dock-navigation" aria-label="Asystent AI">
        <button ref={backButtonRef} type="button" className="dock-button dock-island dock-left-action" onClick={onClose}
          aria-label="Zamknij asystenta" title="Wróć do aplikacji">
          <span className="dock-icon dock-icon-chat" aria-hidden="true"><ChevronRight size={23} /></span>
        </button>
        <div className="dock-center dock-island">
          <form id={composerId} className="dock-composer" onSubmit={(event) => { event.preventDefault(); send(); }}>
            <input ref={inputRef} value={input} aria-label="Wiadomość do AI" placeholder="Zapytaj o swój plan…"
              onChange={(event) => { if (status === "error") resetError(); setInput(event.target.value); }}
              onKeyDown={(event) => { if (event.key === "Enter" && event.nativeEvent.isComposing) event.preventDefault(); }}
              autoComplete="off" />
          </form>
        </div>
        <button type="submit" form={composerId} className="dock-button dock-island dock-right-action"
          aria-label="Wyślij wiadomość" title="Wyślij wiadomość" disabled={!canSend}>
          <span className="dock-accent">
            <span className="dock-icon dock-icon-chat" aria-hidden="true">
              {busy ? <LoaderCircle size={19} className="dock-spin" /> : <SendHorizontal size={19} />}
            </span>
          </span>
        </button>
      </nav>

      <div className="dock-popover">
        <div className="dock-cap">
          <RoundedCorner className="dock-cap-corner dock-cap-corner-left" aria-hidden="true" />
          <RoundedCorner className="dock-cap-corner dock-cap-corner-right" aria-hidden="true" />
          <button type="button" className="dock-tab" onClick={() => setIsChatWindowOpen((prev) => !prev)}
            aria-label={isChatWindowOpen ? "Zwiń chat" : "Rozwiń chat"} aria-expanded={isChatWindowOpen}
            aria-controls="dock-chat-history" title={isChatWindowOpen ? "Zwiń rozmowę" : "Pokaż rozmowę"}>
            <ChevronUp size={23} className={`dock-cap-chevron ${historyExpanded ? "is-rotated" : ""}`} aria-hidden="true" />
          </button>
        </div>
        <div className="dock-history-popup" inert={!historyExpanded ? true : undefined} aria-hidden={!historyExpanded}>
          {chatLoaded && <Suspense fallback={null}><ChatPanel
            isChatMode={open}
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
            onConfirmAbsences={onConfirmAbsences}
            onDrafts={onDrafts}
            large={chatLarge}
            onToggleLarge={() => setChatLarge((previous) => !previous)}
            onResizeStart={startChatResize}
          /></Suspense>}
        </div>
      </div>
      <div className="dock-history-bridge" aria-hidden="true">
        <RoundedCorner className="dock-history-corner" />
      </div>
    </div>
  );
}
