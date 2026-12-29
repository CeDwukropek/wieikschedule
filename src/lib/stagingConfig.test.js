const originalEnv = process.env;

beforeEach(() => {
  jest.resetModules();
  process.env = { ...originalEnv };
});
afterEach(() => { process.env = originalEnv; });

test("staging Supabase client uses the current origin even with production config present", () => {
  process.env.REACT_APP_LOCAL_STAGING = "true";
  process.env.REACT_APP_SUPABASE_URL = "https://production.example.invalid";
  process.env.REACT_APP_SUPABASE_ANON_KEY = "local-anon";
  const PostgrestClient = jest.fn();
  jest.doMock("@supabase/postgrest-js", () => ({ PostgrestClient }));
  require("./supabaseClient");
  expect(PostgrestClient).toHaveBeenCalledWith(`${window.location.origin}/supabase/rest/v1`,
    { headers: { apikey: "local-anon", Authorization: "Bearer local-anon" } });
});

test.each(["true", "false"])("Firebase cloud settings isolation for staging=%s", async (staging) => {
  process.env.REACT_APP_LOCAL_STAGING = staging;
  process.env.REACT_APP_FIREBASE_API_KEY = "synthetic-key";
  process.env.REACT_APP_FIREBASE_AUTH_DOMAIN = "synthetic.invalid";
  process.env.REACT_APP_FIREBASE_PROJECT_ID = "synthetic-project";
  process.env.REACT_APP_FIREBASE_APP_ID = "synthetic-app";
  const getFirestore = jest.fn(() => ({ cloud: true }));
  const getAuth = jest.fn(() => ({ auth: true }));
  jest.doMock("firebase/app", () => ({ getApps: () => [], initializeApp: () => ({}) }));
  jest.doMock("firebase/firestore", () => ({ getFirestore }));
  jest.doMock("firebase/auth", () => ({ getAuth,
    GoogleAuthProvider: jest.fn(() => ({ setCustomParameters: jest.fn() })) }));
  const client = require("./firebaseClient");
  expect(getAuth).toHaveBeenCalledTimes(1);
  expect(client.isFirebaseConfigured).toBe(true);
  // Firestore is never loaded at start, only when an account's settings are read.
  expect(getFirestore).not.toHaveBeenCalled();
  const firestore = await client.loadFirestore();
  if (staging === "true") {
    expect(firestore).toBeNull();
    expect(getFirestore).not.toHaveBeenCalled();
  } else {
    expect(firestore.db).toEqual({ cloud: true });
    expect(getFirestore).toHaveBeenCalledTimes(1);
  }
});
