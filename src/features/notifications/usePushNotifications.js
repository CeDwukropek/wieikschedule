import { useCallback, useEffect, useRef, useState } from 'react';
import { disablePush, enablePush, permission, pushEnabled, pushSupport, readState, selectionKey, sendTestPush, setTopics, syncPush } from './push';

// State and actions of phone notifications for the settings, plus two things done quietly in the background:
// the server learns about a new plan or groups, and signing out turns notifications off on this device.
export function usePushNotifications({ uid, selection }) {
  const enabled = pushEnabled();
  const [state, setState] = useState({ uid: null, on: false, topics: [], ready: false });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const key = selectionKey(selection);
  const latest = useRef(selection);
  latest.current = selection;

  useEffect(() => {
    if (!enabled || !uid) return undefined;
    let active = true;
    readState(uid).then(next => { if (active) setState({ uid, on: next.on, topics: next.topics, ready: true }); }).catch(() => {});
    return () => { active = false; };
  }, [enabled, uid]);

  useEffect(() => {
    if (!enabled || !uid) return undefined;
    const timer = setTimeout(() => { syncPush({ uid, selection: latest.current }).catch(() => {}); }, 1500);
    return () => clearTimeout(timer);
  }, [enabled, uid, key]);

  // Signing out: a shared phone keeps no notifications of the previous account.
  const previousUid = useRef(uid);
  useEffect(() => {
    if (enabled && previousUid.current && !uid) disablePush().catch(() => {});
    previousUid.current = uid;
  }, [enabled, uid]);

  const run = useCallback(async action => {
    setBusy(true); setError('');
    try { await action(); } catch (failure) { setError(failure.message || 'Nie udało się.'); } finally { setBusy(false); }
  }, []);
  const turnOn = useCallback(() => run(async () => {
    const next = await enablePush({ uid, selection: latest.current });
    setState({ uid, on: true, topics: next.topics, ready: true });
  }), [run, uid]);
  const turnOff = useCallback(() => run(async () => {
    await disablePush();
    setState(previous => ({ ...previous, on: false }));
  }), [run]);
  const toggleTopic = useCallback(topic => run(async () => {
    const topics = state.topics.includes(topic) ? state.topics.filter(value => value !== topic) : [...state.topics, topic];
    if (!topics.length) { await disablePush(); setState(previous => ({ ...previous, on: false })); return; }
    await setTopics({ uid, selection: latest.current, topics });
    setState(previous => ({ ...previous, topics }));
  }), [run, state.topics, uid]);
  const test = useCallback(() => run(sendTestPush), [run]);

  if (!enabled || !uid) return null;
  const current = state.uid === uid ? state : { on: false, topics: [], ready: false };
  return { support: pushSupport(), permission: permission(), ready: current.ready, on: current.on, topics: current.topics,
    busy, error, turnOn, turnOff, toggleTopic, test, canEnable: Boolean(selection?.faculty) };
}
