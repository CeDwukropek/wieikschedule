import { useEffect, useMemo, useRef, useState } from "react";
import { sendN8nChatMessage } from "./n8nClient";
import { addEventToMyPlan } from "../my-plan/myPlanApi";
import {sendScheduleAgentMessage} from './scheduleAgentClient';
import {useFirebaseAuth} from '../auth/useFirebaseAuth';
import {clearLocalTokens} from './localOdysseus';

function generateSessionId() {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return crypto.randomUUID();
  }

  return `sess-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function createMessage({
  role,
  text,
  stage = "done",
  errorCode = null,
  payload = null,
}) {
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    role,
    text,
    stage,
    errorCode,
    payload,
    createdAt: new Date().toISOString(),
  };
}

export function useChatbot({
  scheduleName,
  selectedGroups,
  externalSelections,
  notes,
  onMyPlanChanged,
  onOptimisticAdd,
  onOptimisticAddConfirmed,
  onOptimisticAddFailed,
  onProposal,
}) {
  const {user}=useFirebaseAuth();
  const uidRef=useRef(user?.uid);uidRef.current=user?.uid;
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [status, setStatus] = useState("idle");
  const [error, setError] = useState(null);
  const [addingEventId, setAddingEventId] = useState(null);
  const [addedEventIds, setAddedEventIds] = useState(() => new Set());
  const [slotErrors, setSlotErrors] = useState({});
  const abortRef = useRef(null);
  const sessionIdRef = useRef(generateSessionId());
  const selectionKey=JSON.stringify([selectedGroups||{},externalSelections||[]]);

  useEffect(() => () => abortRef.current?.abort(), []);
  useEffect(()=>{clearLocalTokens();},[user?.uid]);
  useEffect(()=>{
    abortRef.current?.abort();setMessages([]);setInput('');setStatus('idle');setError(null);
    sessionIdRef.current=generateSessionId();
  },[user?.uid,scheduleName,selectionKey]);

  const canSend = useMemo(
    () =>
      input.trim().length > 0 && status !== "sending" && status !== "waiting",
    [input, status],
  );

  const sendMessage = async () => {
    const cleanInput = input.trim();
    if (!cleanInput || !canSend) return;

    const userMessage = createMessage({ role: "user", text: cleanInput });
    const loadingMessage = createMessage({
      role: "assistant",
      text: "Thinking...",
      stage: "loading",
    });

    setInput("");
    setError(null);
    setStatus("sending");
    setMessages((prev) => [...prev, userMessage, loadingMessage]);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      setStatus("waiting");

      const owner=user?.uid;
      const send=process.env.REACT_APP_PERSONAL_SCHEDULE==='true'?sendScheduleAgentMessage:sendN8nChatMessage;
      const reply = await send({
        message: cleanInput,
        scheduleName,
        selectedGroups,
        externalSelections,
        notes,
        sessionId: sessionIdRef.current,
        signal: controller.signal,
        history:messages.filter(msg=>msg.stage==='done').slice(-16).map(msg=>({role:msg.role,content:msg.text})),
        // The agent works out from the message what to do (ask, make up, move, cancel, restore, add entries).
        intent:'auto',
      });
      if(controller.signal.aborted||uidRef.current!==owner)return;
      // Private-change previews live in "Mój plan"; entry, group-change and absence previews stay in this conversation.
      reply.proposals?.filter(proposal=>!['plan_items','group_changes','absences'].includes(proposal.type)).forEach(proposal=>onProposal?.(proposal));

      setMessages((prev) =>
        prev.map((msg) =>
          msg.id === loadingMessage.id
            ? {
                ...msg,
                text: reply.output,
                payload: reply,
                stage: "done",
                errorCode: null,
              }
            : msg,
        ),
      );
      setStatus("idle");
    } catch (apiError) {
      if (controller.signal.aborted) return;
      const fallbackMessage = "Sorry, I could not answer that right now.";
      const errorText = apiError?.message || fallbackMessage;

      setMessages((prev) =>
        prev.map((msg) =>
          msg.id === loadingMessage.id
            ? {
                ...msg,
                text: errorText,
                stage: "error",
                errorCode: apiError?.code || "CHATBOT_UNKNOWN_ERROR",
              }
            : msg,
        ),
      );

      setError(errorText);
      setStatus("error");
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
    }
  };

  const resetError = () => {
    if (status === "error") {
      setStatus("idle");
    }
    setError(null);
  };

  const clearConversation = () => {
    abortRef.current?.abort();
    setMessages([]);
    setInput("");
    setError(null);
    setAddingEventId(null);
    setAddedEventIds(new Set());
    setSlotErrors({});
    setStatus("idle");
    sessionIdRef.current=generateSessionId();
  };

  const addSlotToMyPlan = async (slot) => {
    const eventId = String(slot?.event_id || "").trim();

    if (!eventId) {
      setSlotErrors((prev) => ({
        ...prev,
        "": "Nie udalo sie dodac tego terminu. Sprobuj ponownie.",
      }));
      return;
    }

    setSlotErrors((prev) => {
      const next = { ...prev };
      delete next[eventId];
      return next;
    });
    setAddingEventId(eventId);

    // Inform parent to optimistically render this slot immediately
    let optimisticEvent = null;
    try {
      if (typeof onOptimisticAdd === "function") {
        optimisticEvent = onOptimisticAdd(slot);
      }
    } catch (e) {
      // ignore
    }
    try {
      const response = await addEventToMyPlan({ eventId, scheduleName });
      const addedEvent = response?.added_event || null;

      if (
        optimisticEvent?.added_event_id &&
        addedEvent?.id &&
        typeof onOptimisticAddConfirmed === "function"
      ) {
        onOptimisticAddConfirmed({
          temporaryAddedEventId: optimisticEvent.added_event_id,
          confirmedAddedEvent: addedEvent,
        });
      }

      setAddedEventIds((prev) => {
        const next = new Set(prev);
        next.add(eventId);
        return next;
      });

      if (response?.already_added) {
        setSlotErrors((prev) => ({
          ...prev,
          [eventId]: "Ten termin jest juz w Twoim planie.",
        }));
      }

      if (typeof onMyPlanChanged === "function") {
        onMyPlanChanged();
      }
    } catch (addError) {
      if (optimisticEvent?.added_event_id) {
        onOptimisticAddFailed?.(optimisticEvent.added_event_id);
      }
      setSlotErrors((prev) => ({
        ...prev,
        [eventId]:
          addError?.message ||
          "Nie udalo sie dodac tego terminu. Sprobuj ponownie.",
      }));
    } finally {
      setAddingEventId((current) => (current === eventId ? null : current));
    }
  };

  return {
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
  };
}
