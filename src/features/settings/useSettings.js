import { useEffect, useState, useRef } from "react";
import { useGuestId } from "../auth/useGuestId";
import { useFirebaseAuth } from "../auth/useFirebaseAuth";
import { cloudSettingsAvailable } from "../../lib/firebaseClient";
import { useRefreshOnReturn } from "../../lib/useRefreshOnReturn";
import { fetchCloudSettings, saveCloudSettings } from "./settingsApi";

// A signed-in person's settings are kept by the API (Supabase); they used to be read from Firestore in the browser.
// Each save made on this device bumps the counter, so a read that started before it cannot bring back older settings.
let localSaves = 0;

function readSettings(key) {
  try {
    const value = JSON.parse(localStorage.getItem(key));
    return value && typeof value === "object" ? value : null;
  } catch (error) {
    console.error("Failed to load settings:", error);
    return null;
  }
}

// The server can return map keys in a different order from the UI payload.
function serializeSettings(value) {
  return JSON.stringify(value, (_key, item) => {
    if (item && typeof item === "object" && !Array.isArray(item)) {
      return Object.fromEntries(Object.keys(item).sort().map(key => [key, item[key]]));
    }
    return item;
  });
}

// The viewed week belongs to this device; syncing it would write to the server on every week change.
const LOCAL_ONLY = ["weekOffset"];
const cloudPart = (value) => Object.fromEntries(Object.entries(value || {}).filter(([key]) => !LOCAL_ONLY.includes(key)));
const localPart = (value) => Object.fromEntries(Object.entries(value || {}).filter(([key]) => LOCAL_ONLY.includes(key)));
// What the server holds for the account, so unchanged settings are not written again.
const cloudKey = (uid) => `wieikschedule.${uid}.cloudSignature`;
function readCloudSignature(uid) {
  try { return localStorage.getItem(cloudKey(uid)); } catch { return null; }
}
function storeCloudSignature(uid, signature) {
  try { localStorage.setItem(cloudKey(uid), signature); } catch { /* the next save simply writes again */ }
}

// The account last signed in on this device. Firebase takes a moment to restore the session; until then the
// app shows that account's saved settings (its plan and groups) instead of a guest's first plan.
const LAST_ACCOUNT_KEY = "wieikschedule.lastAccount";
function readLastAccount() {
  try { return localStorage.getItem(LAST_ACCOUNT_KEY) || ""; } catch { return ""; }
}
function storeLastAccount(uid) {
  try { if (uid) localStorage.setItem(LAST_ACCOUNT_KEY, uid); else localStorage.removeItem(LAST_ACCOUNT_KEY); }
  catch { /* the next start just waits for the session */ }
}

export function useSettings() {
  const guestId = useGuestId();
  const { user, isLoading: authLoading, isConfigured } = useFirebaseAuth();
  const uid = authLoading ? readLastAccount() : user?.uid;
  const settingsKey = `wieikschedule.${uid || guestId}.settings`;
  useEffect(() => { if (!authLoading) storeLastAccount(user?.uid); }, [authLoading, user?.uid]);
  const [hydration, setHydration] = useState(() => ({
    key: settingsKey, settings: readSettings(settingsKey) || {}, ready: false,
  }));
  const reloadRef = useRef(null);
  const cloud = Boolean(uid) && isConfigured && cloudSettingsAvailable;

  useEffect(() => {
    reloadRef.current = null;
    if (authLoading) return;
    const local = readSettings(settingsKey) || {};
    if (!cloud) {
      setHydration({ key: settingsKey, settings: local, ready: true });
      return;
    }

    setHydration({ key: settingsKey, settings: local, ready: false });
    let cancelled = false;
    let hydrated = false;
    let loading = false;
    const load = () => {
      if (loading) return;
      loading = true;
      const savesBefore = localSaves;
      fetchCloudSettings().then(({ settings: remote }) => {
        if (cancelled) return;
        // A save from this device is newer than what this read saw.
        if (hydrated && savesBefore !== localSaves) return;
        if (remote) storeCloudSignature(uid, serializeSettings(cloudPart(remote)));
        // Our own writes are already reflected in the UI; do not replay them.
        if (hydrated && (!remote || serializeSettings(cloudPart(remote)) === serializeSettings(cloudPart(readSettings(settingsKey))))) return;
        hydrated = true;
        const settings = remote ? { ...cloudPart(remote), ...localPart(readSettings(settingsKey)) } : local;
        try {
          localStorage.setItem(settingsKey, serializeSettings(settings));
        } catch (error) {
          console.error("Failed to cache cloud settings:", error);
        }
        setHydration({ key: settingsKey, settings, ready: true });
      }, error => {
        // A failed read must not allow defaults to overwrite the saved settings: the app keeps this device's copy
        // and saves nothing to the server until a read succeeds (tried again when the app returns to the screen).
        if (!cancelled) console.error("Failed to load settings from the server:", error);
      }).finally(() => { loading = false; });
    };
    reloadRef.current = load;
    load();
    return () => { cancelled = true; reloadRef.current = null; };
  }, [authLoading, uid, cloud, settingsKey]);

  // Another device may have changed the settings; a phone keeps the page open for days.
  useRefreshOnReturn(() => reloadRef.current?.(), { enabled: cloud && !authLoading });

  return {
    savedSettings: hydration.key === settingsKey ? hydration.settings : readSettings(settingsKey) || {},
    isLoading: Boolean(authLoading) || hydration.key !== settingsKey || !hydration.ready,
  };
}

export function usePersistSettings(settings, enabled = true) {
  const guestId = useGuestId();
  const { user, isLoading: authLoading, isConfigured } = useFirebaseAuth();
  const uid = user?.uid;
  const settingsKey = `wieikschedule.${uid || guestId}.settings`;
  const lastSavedSignatureRef = useRef("");
  const signature = serializeSettings([settingsKey, settings]);

  useEffect(() => {
    if (!enabled || authLoading || !settings || !Object.keys(settings).length) return;
    if (signature === lastSavedSignatureRef.current) return;

    // Allow hydration effects to render first and cancel stale writes on changes.
    const timer = setTimeout(() => {
      const serialized = serializeSettings(settings);
      try {
        localStorage.setItem(settingsKey, serialized);
        if (!uid || !isConfigured || !cloudSettingsAvailable) {
          lastSavedSignatureRef.current = signature;
          return;
        }
        const cloud = cloudPart(settings);
        const cloudSignature = serializeSettings(cloud);
        if (readCloudSignature(uid) === cloudSignature) {
          lastSavedSignatureRef.current = signature;
          return;
        }
        // Replace the settings map so deleting sets also removes them remotely.
        localSaves += 1;
        saveCloudSettings(cloud).then(() => {
          storeCloudSignature(uid, cloudSignature);
          lastSavedSignatureRef.current = signature;
        }).catch(error => console.error("Failed to save cloud settings:", error));
      } catch (error) {
        console.error("Failed to save settings:", error);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [settings, signature, settingsKey, enabled, authLoading, uid, isConfigured]);
}
