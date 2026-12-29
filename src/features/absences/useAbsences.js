import { useCallback, useEffect, useState } from "react";
import { planItemsRequest } from "../plan-items/planItemsApi";

// One's attendance marks and limits (signed-in only), with the limits starostas suggest in the shown plans.
export function useAbsences({ enabled, uid, faculties = [] }) {
  const [data, setData] = useState({ marks: [], limits: [], group_limits: [] });
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const shown = faculties.filter(Boolean).join(",");
  const refresh = useCallback(async () => {
    if (!enabled || !uid) return;
    try {
      const result = await planItemsRequest("absences", { query: shown ? { faculties: shown } : undefined });
      setData({ marks: result.marks || [], limits: result.limits || [], group_limits: result.group_limits || [] });
      setError(""); setReady(true);
    } catch (failure) { setError(failure.message || "Nieobecności są chwilowo niedostępne."); }
  }, [enabled, uid, shown]);
  useEffect(() => {
    setData({ marks: [], limits: [], group_limits: [] }); setReady(false); setError("");
    refresh();
  }, [refresh]);

  // Each change is saved at once and shown from the server's answer.
  const mark = useCallback(async (eventId, status) => {
    const { mark: saved } = await planItemsRequest("attendance", { method: "POST", body: { event_id: String(eventId), status } });
    setData(previous => ({ ...previous, marks: [...previous.marks.filter(item => String(item.event_id) !== String(eventId)), ...(saved ? [saved] : [])] }));
    return saved;
  }, []);
  const setLimit = useCallback(async ({ faculty, subject, group, max }) => {
    const body = { faculty, subject, max, ...(group ? { group } : {}) };
    await planItemsRequest("absence-limit", { method: "POST", body });
    setData(previous => {
      if (group) {
        const rest = previous.group_limits.filter(item => !(item.faculty === faculty && item.group === group && item.subject === subject));
        return { ...previous, group_limits: max === null ? rest : [...rest, { faculty, group, subject, max_absences: max }] };
      }
      const rest = previous.limits.filter(item => !(item.faculty === faculty && item.subject === subject));
      return { ...previous, limits: max === null ? rest : [...rest, { faculty, subject, max_absences: max }] };
    });
  }, []);
  return { ...data, ready, error, refresh, mark, setLimit };
}
