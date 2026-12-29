import { Suspense, useEffect, useId, useRef, useState } from "react";
import { LoaderCircle, SendHorizontal } from "lucide-react";
import "./ChatDock.css";
import { useChatbot } from "../../features/chat/useChatbot";
import { useLoadWhenIdle } from "../../lib/useLoadWhenIdle";
import { lazyWithReload } from "../../lib/lazyWithReload";

// The chat (with Markdown) is not needed for the first view of the plan: loaded once the page is idle, or when opened.
const ChatPanel = lazyWithReload(() => import("../../features/chat/ChatPanel"));

// The AI assistant: opened from the Plan header (or the side menu on a computer). On a phone it takes the whole
// screen like the other sheets, on a computer a panel on the right; the message field sits at the bottom, above the
// keyboard. Closing keeps the conversation for the visit.
export default function ChatDock({ open, onClose, chatState, prompt, onPromptUsed }) {
  const {
    scheduleName, selectedGroups, externalSelections, notes, onMyPlanChanged, onOptimisticAdd, onOptimisticAddConfirmed,
    onOptimisticAddFailed, onProposal, entriesEnabled = false, onConfirmEntries, onConfirmGroupChanges, onConfirmAbsences, onDrafts,
  } = chatState || {};
  const [keyboardOffset, setKeyboardOffset] = useState(0);
  const inputRef = useRef(null);
  const composerId = useId();

  const {
    input, setInput, messages, status, error, canSend, sendMessage, resetError, clearConversation,
    addSlotToMyPlan, addingEventId, addedEventIds, slotErrors,
  } = useChatbot({
    scheduleName, selectedGroups, externalSelections, notes, onMyPlanChanged, onOptimisticAdd, onOptimisticAddConfirmed,
    onOptimisticAddFailed, onProposal,
  });

  useEffect(() => {
    if (!open) { setKeyboardOffset(0); return undefined; }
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

  // A question prepared elsewhere (e.g. "find me a makeup") lands in the field, ready to send or change.
  useEffect(() => {
    if (!open || !prompt) return;
    setInput(prompt);
    onPromptUsed?.();
  }, [open, prompt, setInput, onPromptUsed]);

  useEffect(() => {
    if (!open) return undefined;
    const handleKey = event => { if (event.key === "Escape") onClose(); };
    document.addEventListener("keydown", handleKey);
    return () => document.removeEventListener("keydown", handleKey);
  }, [open, onClose]);

  const chatLoaded = useLoadWhenIdle(open);
  const busy = status === "sending" || status === "waiting";
  const send = async () => { if (canSend) await sendMessage(); };

  return (
    <div className={`chat-sheet ${open ? "is-open" : ""}`} style={{ "--keyboard-offset": `${keyboardOffset}px` }}
      inert={!open ? true : undefined} aria-hidden={!open} role="dialog" aria-modal={open || undefined} aria-label="Asystent AI">
      <div className="chat-sheet-backdrop" onClick={onClose} aria-hidden="true" />
      <div className="chat-sheet-panel">
        <div className="chat-sheet-body">
          {chatLoaded ? <Suspense fallback={<p className="chat-sheet-loading" role="status">Wczytywanie asystenta…</p>}><ChatPanel
            isChatMode={open}
            isChatWindowOpen={open}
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
            onClose={onClose}
          /></Suspense> : <p className="chat-sheet-loading" role="status">Wczytywanie asystenta…</p>}
        </div>
        <form id={composerId} className="chat-composer" onSubmit={event => { event.preventDefault(); send(); }}>
          <input ref={inputRef} value={input} aria-label="Wiadomość do AI" placeholder="Zapytaj o swój plan…"
            onChange={event => { if (status === "error") resetError(); setInput(event.target.value); }}
            onKeyDown={event => { if (event.key === "Enter" && event.nativeEvent.isComposing) event.preventDefault(); }}
            autoComplete="off" />
          <button type="submit" className="chat-send" aria-label="Wyślij wiadomość" title="Wyślij wiadomość" disabled={!canSend}>
            {busy ? <LoaderCircle size={19} className="dock-spin" aria-hidden="true" /> : <SendHorizontal size={19} aria-hidden="true" />}
          </button>
        </form>
      </div>
    </div>
  );
}
