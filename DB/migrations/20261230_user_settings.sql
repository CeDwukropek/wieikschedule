-- STAGING FIRST. Moves the last private data out of Firestore: a signed-in person's app settings (Firestore
-- userSettings) and their AI provider choice with the encrypted API key (Firestore scheduleAiCredentials).
-- Written only by the backend (service_role), like the other private tables. Additive: new tables only.
-- Firestore keeps its copies; the API copies each account on first use (and scripts/copy-firestore-settings.cjs
-- copies everyone at once). Old documents are left in place until they are deleted by hand.
BEGIN;

-- The settings map exactly as the app sends it (group sets, view options, colours). One row per account.
CREATE TABLE public.user_settings (
  user_id uuid PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  settings jsonb NOT NULL CHECK (jsonb_typeof(settings) = 'object' AND pg_column_size(settings) <= 262144),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- The key stays encrypted by the API (AES-256-GCM, bound to the Firebase uid), so a copy from Firestore is moved
-- as is and the database never holds a readable key.
CREATE TABLE public.ai_credentials (
  user_id uuid PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  provider text NOT NULL CHECK (provider IN ('n8n','odysseus')),
  model text NOT NULL DEFAULT '' CHECK (length(model) <= 128),
  local_endpoint text NOT NULL DEFAULT '' CHECK (length(local_endpoint) <= 2048),
  local_endpoint_id text NOT NULL DEFAULT '' CHECK (length(local_endpoint_id) <= 128),
  local_model text NOT NULL DEFAULT '' CHECK (length(local_model) <= 128),
  local_memory boolean NOT NULL DEFAULT false,
  encrypted_key jsonb CHECK (encrypted_key IS NULL OR jsonb_typeof(encrypted_key) = 'object'),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.user_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_credentials ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.user_settings, public.ai_credentials FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_settings, public.ai_credentials TO service_role;
NOTIFY pgrst, 'reload schema';
COMMIT;
