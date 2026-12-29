import { PostgrestClient } from "@supabase/postgrest-js";

// Przeglądarkowy klient Supabase (anon), tylko do odczytu planu (tabele `events`, `timetable_versions`,
// widok `event_directory`). Zapisy idą przez API z service-role key (zob. api/_lib/supabaseAdmin.js).
// The browser only ever reads tables, so it uses the PostgREST client alone: the same `.from().select()` as
// supabase-js, without auth, realtime, storage and functions (about 180 KB less JavaScript).

const supabaseUrl = process.env.REACT_APP_LOCAL_STAGING === "true"
  ? `${window.location.origin}/supabase`
  : String(process.env.REACT_APP_SUPABASE_URL || "").trim().replace(/\/+$/, "");
const supabaseAnonKey = String(
  process.env.REACT_APP_SUPABASE_ANON_KEY || "",
).trim();

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

export const supabase = isSupabaseConfigured
  ? new PostgrestClient(`${supabaseUrl}/rest/v1`, {
    headers: { apikey: supabaseAnonKey, Authorization: `Bearer ${supabaseAnonKey}` },
  })
  : null;
