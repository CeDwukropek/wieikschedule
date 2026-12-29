-- Audit of 2026-12: default grants, the cross-plan week and the browse directory.

-- 1. Supabase grants everything on new objects in public to anon and authenticated by default. Every private table
--    and function revokes that explicitly; stop granting it, so one forgotten REVOKE cannot expose a new table.
--    Applies to objects created later by the role running this (postgres); review grants of supabase_admin too.
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM PUBLIC, anon, authenticated;

-- 2. The browse week reads every plan's classes in one week: filter by date, not by plan.
CREATE INDEX IF NOT EXISTS events_active_date_idx ON public.events (date, start_time)
  WHERE status IS NULL OR status IN ('aktywne', 'wolne');

-- 3. The browse search needs instructors, rooms and subjects of all plans with how often each occurs. Reading every
--    class for that moved the whole semester (thousands of rows, in pages of 1000) to each phone; this returns the
--    distinct combinations. Reads events with the caller's rights (its public read policy applies).
CREATE OR REPLACE VIEW public.event_directory WITH (security_invoker = true) AS
  SELECT faculty, instructor, room, subject, count(*)::integer AS n
  FROM public.events
  WHERE status IS NULL OR status = 'aktywne'
  GROUP BY faculty, instructor, room, subject;
REVOKE ALL ON public.event_directory FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.event_directory TO anon, authenticated, service_role;
