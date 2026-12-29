import { planItemsRequest } from '../plan-items/planItemsApi';

// Phone notifications (Web Push) on this device: turning them on and off, and keeping the server's copy of the
// plan and groups this device shows up to date (the sender uses it to pick reminders and the starosta's changes).
const STORE_KEY = 'wieikschedule.push';
export const PUSH_TOPICS = ['reminders', 'changes'];

export const pushEnabled = () => process.env.REACT_APP_PUSH_NOTIFICATIONS === 'true';

const isIos = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isStandalone = () => window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true;

// unsupported | ios-install (Safari on iPhone only allows it for an app added to the home screen) | ready
export function pushSupport() {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return 'unsupported';
  if (!('PushManager' in window) || !('Notification' in window)) return isIos() && !isStandalone() ? 'ios-install' : 'unsupported';
  return 'ready';
}
export const permission = () => (typeof Notification === 'undefined' ? 'default' : Notification.permission);

function readStore() {
  try { return JSON.parse(localStorage.getItem(STORE_KEY)) || null; } catch { return null; }
}
function writeStore(value) {
  try { if (value) localStorage.setItem(STORE_KEY, JSON.stringify(value)); else localStorage.removeItem(STORE_KEY); } catch { /* kept for this visit */ }
}
export const selectionKey = selection => JSON.stringify(selection || null);

async function registration() {
  return navigator.serviceWorker.ready;
}
export async function currentSubscription() {
  if (pushSupport() !== 'ready') return null;
  const ready = await Promise.race([registration(), new Promise(resolve => setTimeout(() => resolve(null), 3000))]);
  return ready ? ready.pushManager.getSubscription() : null;
}
// The stored state, valid only for this account and the browser's current subscription.
export async function readState(uid) {
  const subscription = await currentSubscription();
  const stored = readStore();
  if (!subscription || !stored || stored.uid !== uid || stored.endpoint !== subscription.endpoint) return { on: false, topics: PUSH_TOPICS, subscription };
  return { on: true, topics: stored.topics || PUSH_TOPICS, subscription };
}

async function save(uid, subscription, selection, topics) {
  await planItemsRequest('push-subscribe', { method: 'POST', body: { subscription: subscription.toJSON(), selection, topics } });
  writeStore({ uid, endpoint: subscription.endpoint, selection: selectionKey(selection), topics });
}

export async function enablePush({ uid, selection, topics = PUSH_TOPICS }) {
  if (!selection?.faculty) throw new Error('Najpierw wybierz plan i grupy.');
  const config = await planItemsRequest('push-config');
  if (!config.enabled || !config.public_key) throw new Error('Powiadomienia nie są jeszcze włączone na serwerze.');
  const answer = await Notification.requestPermission();
  if (answer !== 'granted') throw Object.assign(new Error('Bez zgody przeglądarki powiadomienia nie mogą działać.'), { code: 'DENIED' });
  const ready = await registration();
  let subscription = await ready.pushManager.getSubscription();
  // A subscription made for another server key can't be reused.
  if (subscription && subscription.options?.applicationServerKey) {
    const key = btoa(String.fromCharCode(...new Uint8Array(subscription.options.applicationServerKey)))
      .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    if (key !== config.public_key) { await subscription.unsubscribe(); subscription = null; }
  }
  subscription = subscription || await ready.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: config.public_key });
  await save(uid, subscription, selection, topics);
  return { on: true, topics, subscription };
}

export async function setTopics({ uid, selection, topics }) {
  const subscription = await currentSubscription();
  if (!subscription) throw new Error('Powiadomienia są wyłączone na tym urządzeniu.');
  await save(uid, subscription, selection, topics);
}

// Works without signing in (the endpoint is the device's own secret), so it also runs right after signing out.
export async function disablePush() {
  const subscription = await currentSubscription();
  writeStore(null);
  if (!subscription) return;
  const { endpoint } = subscription;
  await subscription.unsubscribe().catch(() => {});
  await fetch(`${process.env.REACT_APP_API_BASE_URL || ''}/api/plan-items/push-unsubscribe`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ endpoint }),
  }).catch(() => {});
}

export async function sendTestPush() {
  const subscription = await currentSubscription();
  if (!subscription) throw new Error('Powiadomienia są wyłączone na tym urządzeniu.');
  await planItemsRequest('push-test', { method: 'POST', body: { endpoint: subscription.endpoint } });
}

// After a change of plan or groups (or a renewed subscription), the server gets the new ones.
export async function syncPush({ uid, selection }) {
  if (!uid || !selection?.faculty || permission() !== 'granted') return false;
  const stored = readStore();
  if (!stored || stored.uid !== uid) return false;
  const subscription = await currentSubscription();
  if (!subscription) { writeStore(null); return false; }
  if (stored.endpoint === subscription.endpoint && stored.selection === selectionKey(selection)) return false;
  await save(uid, subscription, selection, stored.topics || PUSH_TOPICS);
  return true;
}
