-- STAGING FIRST. Requires 20261025_plan_items_and_roles.sql and 20261031_group_schedule_changes.sql.
-- Phone notifications (Web Push): the devices that asked for them and what has already been sent.
-- Written only by the backend (service_role), like the other private tables. Additive: new tables only.
BEGIN;

-- One row per browser/phone. The device sends the plan and groups it shows, so that notifications follow what the
-- person sees there (also guests' devices never get one: a subscription needs an account).
CREATE TABLE public.push_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  endpoint text NOT NULL UNIQUE CHECK (length(endpoint) BETWEEN 20 AND 1024 AND endpoint LIKE 'https://%'),
  p256dh text NOT NULL CHECK (length(p256dh) BETWEEN 80 AND 100),
  auth text NOT NULL CHECK (length(auth) BETWEEN 16 AND 32),
  selection jsonb NOT NULL CHECK (octet_length(selection::text) <= 1024),
  topics text[] NOT NULL DEFAULT ARRAY['reminders','changes']::text[]
    CHECK (topics <@ ARRAY['reminders','changes']::text[]),
  failures integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  last_sent_at timestamptz
);
CREATE INDEX push_subscriptions_user_idx ON public.push_subscriptions (user_id);

-- What was sent to whom (a reminder instant, a change), so that overlapping runs never send twice.
-- Rows older than 30 days are removed by the sender.
CREATE TABLE public.push_deliveries (
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  key text NOT NULL CHECK (length(key) <= 200),
  sent_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, key)
);
CREATE INDEX push_deliveries_sent_idx ON public.push_deliveries (sent_at);

-- The sender reads recent changes; both history tables had only an index by item/event.
CREATE INDEX IF NOT EXISTS plan_item_history_created_idx ON public.plan_item_history (created_at);
CREATE INDEX IF NOT EXISTS group_schedule_override_history_created_idx ON public.group_schedule_override_history (created_at);

ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.push_deliveries ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.push_subscriptions, public.push_deliveries FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.push_subscriptions, public.push_deliveries TO service_role;
-- The sender reads group change history (until now only written by apply_group_schedule_changes).
GRANT SELECT ON public.group_schedule_override_history TO service_role;
NOTIFY pgrst, 'reload schema';
COMMIT;
