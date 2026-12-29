-- STAGING FIRST. Requires 20261025_plan_items_and_roles.sql. Absences ("Nieobecności"): one's own attendance marks
-- per class occurrence, one's own limit of absences per subject, and a limit a starosta suggests for a group.
-- Written only by the backend (service_role), like the other private tables. Additive: new tables only.
BEGIN;

-- One mark per person and class occurrence. Subject, kind, group, date and time are copied from the class when it
-- is marked, so that the list survives later changes of the plan.
CREATE TABLE public.attendance (
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  event_id uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  status text NOT NULL CHECK (status IN ('absent','present')),
  faculty text NOT NULL CHECK (length(faculty) BETWEEN 1 AND 256),
  subject text NOT NULL CHECK (length(subject) BETWEEN 1 AND 512),
  class_type text CHECK (length(class_type) <= 256),
  "group" text CHECK (length("group") <= 128),
  date date NOT NULL,
  start_time time,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, event_id)
);
CREATE INDEX attendance_user_subject_idx ON public.attendance (user_id, faculty, subject);

-- Each person sets their own limit per subject.
CREATE TABLE public.absence_limits (
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  faculty text NOT NULL CHECK (length(faculty) BETWEEN 1 AND 256),
  subject text NOT NULL CHECK (length(subject) BETWEEN 1 AND 512),
  max_absences integer NOT NULL CHECK (max_absences BETWEEN 0 AND 30),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, faculty, subject)
);

-- A limit suggested by a starosta for a group's subject; it only pre-fills the person's own limit.
-- Readable by everyone through the API (like group entries); the holder is never shown.
CREATE TABLE public.group_absence_limits (
  faculty text NOT NULL CHECK (length(faculty) BETWEEN 1 AND 256),
  "group" text NOT NULL CHECK (length("group") BETWEEN 1 AND 128),
  subject text NOT NULL CHECK (length(subject) BETWEEN 1 AND 512),
  max_absences integer NOT NULL CHECK (max_absences BETWEEN 0 AND 30),
  set_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (faculty, "group", subject)
);

ALTER TABLE public.attendance ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.absence_limits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.group_absence_limits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.attendance, public.absence_limits, public.group_absence_limits FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.attendance, public.absence_limits, public.group_absence_limits TO service_role;
NOTIFY pgrst, 'reload schema';
COMMIT;
