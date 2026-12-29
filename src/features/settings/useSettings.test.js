import { act, renderHook } from "@testing-library/react";
import { fetchCloudSettings, saveCloudSettings } from "./settingsApi";
import { useSettings, usePersistSettings } from "./useSettings";
import { useGroupSets } from "../schedule/hooks/useGroupSets";

let mockAuth;
jest.mock("../auth/useFirebaseAuth", () => ({ useFirebaseAuth: () => mockAuth }));
jest.mock("../auth/useGuestId", () => ({ useGuestId: () => "guest" }));
jest.mock("../../lib/firebaseClient", () => ({ cloudSettingsAvailable: true }));
jest.mock("./settingsApi", () => ({ fetchCloudSettings: jest.fn(), saveCloudSettings: jest.fn() }));

// Each read waits until the test answers it: answer(settings) or fail(error), oldest first.
let reads;
function answer(settings, index = 0) {
  return act(async () => { reads[index].resolve({ settings, updated_at: settings ? "2026-12-29T10:00:00.000Z" : null }); });
}
function failRead(error, index = 0) {
  return act(async () => { reads[index].reject(error); });
}
const configs = [{ type: "Ć", prefix: "Ć" }];
const cloudSettings = {
  scheduleGroupSets: { main: { sets: [{ id: "custom", name: "Saved on A", groups: { "Ć": "Ć5" }, externalSelections: [] }] } },
  activeGroupSetBySchedule: { main: "custom" },
};
function useSyncedGroups() {
  const loaded = useSettings();
  const groups = useGroupSets({ savedSettings: loaded.savedSettings, currentSchedule: "main", groupConfigs: configs });
  usePersistSettings({ scheduleGroupSets: groups.scheduleGroupSets,
    activeGroupSetBySchedule: groups.activeGroupSetBySchedule }, !loaded.isLoading);
  return { ...loaded, ...groups };
}
const tick = () => act(() => jest.advanceTimersByTime(300));
const flush = () => act(async () => {});
function returnToApp() {
  act(() => { jest.advanceTimersByTime(31 * 1000); window.dispatchEvent(new Event("focus")); });
}

beforeEach(() => {
  jest.useFakeTimers();
  localStorage.clear();
  jest.clearAllMocks();
  mockAuth = { user: { uid: "account-a" }, isConfigured: true, isLoading: false };
  reads = [];
  fetchCloudSettings.mockImplementation(() => new Promise((resolve, reject) => reads.push({ resolve, reject })));
  saveCloudSettings.mockResolvedValue({ updated_at: "2026-12-29T10:00:01.000Z" });
});
afterEach(() => jest.useRealTimers());

test("device B cannot overwrite cloud sets before the server read and does not write them back unchanged", async () => {
  const { result } = renderHook(useSyncedGroups);
  tick();
  expect(saveCloudSettings).not.toHaveBeenCalled();
  expect(result.current.isLoading).toBe(true);
  await answer(cloudSettings);
  expect(result.current.activeGroupSetName).toBe("Saved on A");
  tick();
  await flush();
  expect(saveCloudSettings).not.toHaveBeenCalled();
  act(() => result.current.handleGroupChange("Ć", "Ć7"));
  tick();
  await flush();
  expect(saveCloudSettings).toHaveBeenCalledTimes(1);
  expect(saveCloudSettings.mock.calls[0][0].scheduleGroupSets.main.sets[0].groups).toEqual({ "Ć": "Ć7" });
});

test("the viewed week stays on this device and is never written to the cloud", async () => {
  function useWeek({ weekOffset }) {
    const loaded = useSettings();
    usePersistSettings({ ...cloudSettings, weekOffset }, !loaded.isLoading);
    return loaded;
  }
  const { result, rerender } = renderHook(useWeek, { initialProps: { weekOffset: 0 } });
  await answer({ ...cloudSettings, weekOffset: 7 });
  expect(result.current.savedSettings.weekOffset).toBeUndefined();
  for (const weekOffset of [1, 2, 3]) {
    rerender({ weekOffset });
    tick();
    await flush();
  }
  expect(saveCloudSettings).not.toHaveBeenCalled();
  expect(JSON.parse(localStorage.getItem("wieikschedule.account-a.settings")).weekOffset).toBe(3);
});

test("auth restoration blocks guest persistence and waits with the server read", () => {
  mockAuth = { ...mockAuth, user: null, isLoading: true };
  renderHook(useSyncedGroups);
  tick();
  expect(localStorage.getItem("wieikschedule.guest.settings")).toBeNull();
  expect(fetchCloudSettings).not.toHaveBeenCalled();
  expect(saveCloudSettings).not.toHaveBeenCalled();
});

test("switching accounts clears old sets and waits for the new account", async () => {
  const { result, rerender } = renderHook(useSyncedGroups);
  await answer(cloudSettings);
  mockAuth = { ...mockAuth, user: { uid: "account-b" } };
  rerender();
  tick();
  expect(saveCloudSettings).not.toHaveBeenCalled();
  expect(result.current.activeGroupSetName).toBe("Zestaw 1");
  expect(result.current.isLoading).toBe(true);
  await answer(null, 1);
  tick();
  await flush();
  expect(saveCloudSettings).toHaveBeenCalledTimes(1);
  expect(saveCloudSettings.mock.calls[0][0].scheduleGroupSets.main.sets[0].groups).toEqual({ "Ć": "Ć1" });
});

test("changes from another device arrive when the app returns, unchanged reads do not rehydrate", async () => {
  const { result } = renderHook(useSyncedGroups);
  await answer(cloudSettings);
  const initial = result.current.savedSettings;
  returnToApp();
  await answer({ activeGroupSetBySchedule: cloudSettings.activeGroupSetBySchedule,
    scheduleGroupSets: cloudSettings.scheduleGroupSets }, 1);
  expect(result.current.savedSettings).toBe(initial);
  const changed = { ...cloudSettings, activeGroupSetBySchedule: { main: "different" } };
  returnToApp();
  await answer(changed, 2);
  expect(result.current.savedSettings).toEqual(changed);
});

test("a read that started before a local save cannot bring back older settings", async () => {
  const { result } = renderHook(useSyncedGroups);
  await answer(cloudSettings);
  returnToApp();
  act(() => result.current.handleGroupChange("Ć", "Ć7"));
  tick();
  await flush();
  await answer({ ...cloudSettings, activeGroupSetBySchedule: { main: "stale" } }, 1);
  expect(result.current.savedSettings.activeGroupSetBySchedule).toEqual({ main: "custom" });
});

test("a failed initial server read cannot enable cloud writes, and is tried again on return", async () => {
  const log = jest.spyOn(console, "error").mockImplementation(() => {});
  const { result } = renderHook(useSyncedGroups);
  await failRead(new Error("offline"));
  tick();
  expect(result.current.isLoading).toBe(true);
  expect(saveCloudSettings).not.toHaveBeenCalled();
  returnToApp();
  await answer(cloudSettings, 1);
  expect(result.current.isLoading).toBe(false);
  expect(result.current.activeGroupSetName).toBe("Saved on A");
  log.mockRestore();
});

test("while the session is restored, the last account's saved settings are used, not a guest's", () => {
  localStorage.clear();
  localStorage.setItem("wieikschedule.lastAccount", "user-a");
  localStorage.setItem("wieikschedule.user-a.settings", JSON.stringify({ currentSchedule: "EiAs3" }));
  localStorage.setItem("wieikschedule.guest.settings", JSON.stringify({ currentSchedule: "AwP4.0s2" }));
  mockAuth = { user: null, isLoading: true, isConfigured: true };
  const { result, rerender } = renderHook(() => useSettings());
  expect(result.current.savedSettings.currentSchedule).toBe("EiAs3");
  expect(result.current.isLoading).toBe(true);
  // Signed out meanwhile: the guest's settings, and the device forgets the account.
  mockAuth = { user: null, isLoading: false, isConfigured: true };
  rerender();
  expect(result.current.savedSettings.currentSchedule).toBe("AwP4.0s2");
  expect(localStorage.getItem("wieikschedule.lastAccount")).toBeNull();
});
