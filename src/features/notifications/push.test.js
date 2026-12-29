import { syncPush } from './push';
import { planItemsRequest } from '../plan-items/planItemsApi';

jest.mock('../plan-items/planItemsApi', () => ({ planItemsRequest: jest.fn(async () => ({ ok: true })) }));
jest.mock('../../lib/firebaseClient', () => ({ auth: null }));

const subscription = { endpoint: 'https://fcm.googleapis.com/fcm/send/a', toJSON: () => ({ endpoint: 'https://fcm.googleapis.com/fcm/send/a', keys: {} }) };
beforeEach(() => {
  localStorage.clear();
  planItemsRequest.mockClear();
  global.Notification = { permission: 'granted' };
  window.PushManager = function PushManager() {};
  Object.defineProperty(navigator, 'serviceWorker', { configurable: true,
    value: { ready: Promise.resolve({ pushManager: { getSubscription: async () => subscription } }) } });
});

test('a new plan or groups is sent to the server once; other accounts and unchanged selections are left alone', async () => {
  const selection = { faculty: 'EiT1', groups: { L: 'L1' } };
  localStorage.setItem('wieikschedule.push', JSON.stringify({ uid: 'u1', endpoint: subscription.endpoint, selection: JSON.stringify(selection), topics: ['reminders'] }));
  expect(await syncPush({ uid: 'u1', selection })).toBe(false);
  expect(await syncPush({ uid: 'u2', selection: { ...selection, groups: { L: 'L2' } } })).toBe(false);
  expect(await syncPush({ uid: 'u1', selection: { ...selection, groups: { L: 'L2' } } })).toBe(true);
  expect(planItemsRequest).toHaveBeenCalledWith('push-subscribe', { method: 'POST',
    body: { subscription: subscription.toJSON(), selection: { faculty: 'EiT1', groups: { L: 'L2' } }, topics: ['reminders'] } });
  expect(await syncPush({ uid: 'u1', selection: { ...selection, groups: { L: 'L2' } } })).toBe(false);
});
