import { AuthContext } from "./useFirebaseAuth";
import { useCallback, useEffect, useState, useMemo } from "react";
import {
  browserLocalPersistence,
  getRedirectResult,
  onAuthStateChanged,
  setPersistence,
  signInWithPopup,
  signInWithRedirect,
  signOut,
} from "firebase/auth";
import {
  auth,
  googleProvider,
  isFirebaseConfigured,
} from "../../lib/firebaseClient";
import { clearAccountCache } from "../../lib/deviceCache";

// Set just before a sign-in by redirect, so only the start that comes back from Google asks for its result: on any
// other start getRedirectResult loads Google's sign-in frame for nothing.
const REDIRECT_KEY = "wieikschedule.authRedirect";
const redirectPending = () => { try { return sessionStorage.getItem(REDIRECT_KEY) === "1"; } catch { return true; } };
const markRedirect = (pending) => {
  try { if (pending) sessionStorage.setItem(REDIRECT_KEY, "1"); else sessionStorage.removeItem(REDIRECT_KEY); } catch { /* unavailable */ }
};

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [authError, setAuthError] = useState("");

  useEffect(() => {
    if (!isFirebaseConfigured || !auth) {
      setIsLoading(false);
      return undefined;
    }

    let isMounted = true;

    setPersistence(auth, browserLocalPersistence).catch((error) => {
      if (!isMounted) return;
      setAuthError(error?.message || "Nie udało się ustawić trwałej sesji.");
    });

    if (redirectPending()) getRedirectResult(auth)
      .then(() => markRedirect(false))
      .catch((error) => {
        markRedirect(false);
        if (!isMounted) return;
        setAuthError(
          error?.message ||
            "Nie udało się dokończyć logowania po przekierowaniu.",
        );
      });

    const unsubscribe = onAuthStateChanged(
      auth,
      (nextUser) => {
        if (!isMounted) return;
        setUser(nextUser || null);
        setIsLoading(false);
      },
      (error) => {
        if (!isMounted) return;
        setAuthError(
          error?.message || "Nie udało się odczytać sesji logowania.",
        );
        setIsLoading(false);
      },
    );

    return () => {
      isMounted = false;
      unsubscribe();
    };
  }, []);

  const signInWithGoogle = useCallback(async () => {
    if (!isFirebaseConfigured || !auth || !googleProvider) {
      setAuthError("Firebase Auth nie jest jeszcze skonfigurowany.");
      return;
    }

    setAuthError("");
    try {
      try {
        await signInWithPopup(auth, googleProvider);
        return;
      } catch (popupError) {
        const popupCode = String(popupError?.code || "");
        const shouldFallbackToRedirect =
          popupCode === "auth/popup-blocked" ||
          popupCode === "auth/popup-closed-by-user" ||
          popupCode === "auth/cancelled-popup-request" ||
          popupCode === "auth/web-storage-unsupported";

        if (!shouldFallbackToRedirect) {
          throw popupError;
        }
      }

      markRedirect(true);
      await signInWithRedirect(auth, googleProvider);
    } catch (error) {
      setAuthError(error?.message || "Logowanie Google nie powiodło się.");
    }
  }, []);

  const signOutUser = useCallback(async () => {
    if (!auth) return;

    setAuthError("");
    const uid = auth.currentUser?.uid;
    try {
      await signOut(auth);
      if (uid) clearAccountCache(uid);
    } catch (error) {
      setAuthError(error?.message || "Wylogowanie nie powiodło się.");
    }
  }, []);

  const value = useMemo(() => ({
    user,
    authError,
    isLoading,
    isConfigured: isFirebaseConfigured,
    signInWithGoogle,
    signOutUser,
  }), [user, authError, isLoading, signInWithGoogle, signOutUser]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
