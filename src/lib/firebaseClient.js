import { getApp, getApps, initializeApp } from "firebase/app";
import { getAuth, GoogleAuthProvider } from "firebase/auth";

const firebaseConfig = {
  apiKey: String(process.env.REACT_APP_FIREBASE_API_KEY || "").trim(),
  authDomain: String(process.env.REACT_APP_FIREBASE_AUTH_DOMAIN || "").trim(),
  projectId: String(process.env.REACT_APP_FIREBASE_PROJECT_ID || "").trim(),
  appId: String(process.env.REACT_APP_FIREBASE_APP_ID || "").trim(),
  messagingSenderId: String(process.env.REACT_APP_FIREBASE_MESSAGING_SENDER_ID || "").trim(),
  storageBucket: String(process.env.REACT_APP_FIREBASE_STORAGE_BUCKET || "").trim(),
  measurementId: String(process.env.REACT_APP_FIREBASE_MEASUREMENT_ID || "").trim(),
};

const requiredKeys = ["apiKey", "authDomain", "projectId", "appId"];

const isFirebaseConfigured = requiredKeys.every((key) =>
  Boolean(firebaseConfig[key]),
);

let app = null;
let auth = null;
let googleProvider = null;

if (isFirebaseConfigured) {
  app = getApps().length ? getApp() : initializeApp(firebaseConfig);
  auth = getAuth(app);
  googleProvider = new GoogleAuthProvider();
  googleProvider.setCustomParameters({ prompt: "select_account" });
}

// Staging keeps the existing Firebase login, but never reads/writes cloud settings.
const cloudSettingsAvailable = isFirebaseConfigured && process.env.REACT_APP_LOCAL_STAGING !== "true";

// Firestore (about 230 KB) holds only a signed-in person's settings, so guests never download it: it is loaded
// the first time an account needs it. Once loaded, loadedFirestore() hands it out without waiting.
let firestore = null;
let firestoreRequest = null;
function loadedFirestore() {
  return firestore;
}
function loadFirestore() {
  if (!cloudSettingsAvailable) return Promise.resolve(null);
  if (firestore) return Promise.resolve(firestore);
  if (!firestoreRequest) {
    firestoreRequest = import("firebase/firestore").then(module => {
      const { doc, onSnapshot, serverTimestamp, setDoc, getFirestore } = module;
      firestore = { db: getFirestore(app), doc, onSnapshot, serverTimestamp, setDoc };
      return firestore;
    }).catch(error => {
      firestoreRequest = null;
      throw error;
    });
  }
  return firestoreRequest;
}

export { auth, googleProvider, isFirebaseConfigured, cloudSettingsAvailable, loadFirestore, loadedFirestore };
