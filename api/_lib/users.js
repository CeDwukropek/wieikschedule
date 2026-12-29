async function getUserIdByFirebaseUid(supabase, firebaseUid) {
  // Użytkownik może nie istnieć w tabeli `users` (np. pierwszy request).
  // Wtedy zwracamy pustą listę dopisanych eventów.
  const { data, error } = await supabase
    .from("users")
    .select("id")
    .eq("firebase_uid", firebaseUid)
    .maybeSingle();

  if (error) {
    throw error;
  }

  return data?.id || null;
}

// A warm function instance remembers accounts it has seen, so a request does not write to `users` each time (the
// upsert was a database write on every GET). Kept briefly: a removed account is noticed within minutes.
const KNOWN_TTL_MS = 10 * 60 * 1000;
const known = new Map();

async function resolveUserIdByFirebaseUid(supabase, firebaseUid) {
  const remembered = known.get(firebaseUid);
  if (remembered && Date.now() - remembered.at < KNOWN_TTL_MS) return remembered.id;
  // Mapowanie użytkownika Firebase -> user_id w Supabase: najpierw odczyt, a upsert tylko przy pierwszym użyciu.
  const existing = await getUserIdByFirebaseUid(supabase, firebaseUid).catch(() => null);
  if (existing) {
    known.set(firebaseUid, { id: existing, at: Date.now() });
    return existing;
  }
  const { data, error } = await supabase
    .from("users")
    .upsert(
      {
        firebase_uid: firebaseUid,
      },
      {
        onConflict: "firebase_uid",
      },
    )
    .select("id")
    .single();

  if (error || !data?.id) {
    const err = new Error("Nie udalo sie przygotowac konta uzytkownika.");
    err.statusCode = 500;
    err.code = "USER_RESOLVE_FAILED";
    throw err;
  }

  known.set(firebaseUid, { id: data.id, at: Date.now() });
  return data.id;
}

module.exports = { getUserIdByFirebaseUid, resolveUserIdByFirebaseUid };
