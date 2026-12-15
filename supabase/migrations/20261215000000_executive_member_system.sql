-- =====================================================================
-- Al-Ahsan Foundation Bangladesh - Executive Member Management System
-- Additive migration: creates new executive_* tables only. Existing tables
-- (site_settings, donations, expenses) are not modified.
--
-- Security model
--   * Every table here is reachable ONLY through the server API
--     (Vercel / Netlify function using SUPABASE_SERVICE_ROLE_KEY).
--   * RLS is enabled with no anon/authenticated policies and all table
--     privileges are revoked from anon and authenticated, so the public
--     anon key cannot read mobile numbers, password hashes or reports.
--   * executive_audit_log is append-only for everyone, including the
--     service role (UPDATE / DELETE / TRUNCATE are blocked by triggers).
-- Safe to run more than once.
-- =====================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ---------------------------------------------------------------------
-- 1. Members
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.executive_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  serial_no integer NOT NULL CHECK (serial_no > 0),
  full_name text NOT NULL CHECK (char_length(full_name) BETWEEN 2 AND 120),
  father_name text NOT NULL CHECK (char_length(father_name) BETWEEN 2 AND 120),
  area text NOT NULL CHECK (char_length(area) BETWEEN 2 AND 120),
  mobile text NOT NULL CHECK (mobile ~ '^01[3-9][0-9]{8}$'),
  photo_url text,
  designation text,
  show_in_directory boolean NOT NULL DEFAULT true,
  login_enabled boolean NOT NULL DEFAULT true,
  status text NOT NULL DEFAULT 'pending_verification'
    CHECK (status IN ('pending_verification','pending_approval','approved','rejected','suspended')),
  permissions text[] NOT NULL DEFAULT '{}',
  password_hash text,
  password_reset_required boolean NOT NULL DEFAULT false,
  activation_code_hash text,
  activation_code_expires_at timestamptz,
  verified_with_code boolean NOT NULL DEFAULT false,
  verification_started_at timestamptz,
  submitted_at timestamptz,
  failed_attempts integer NOT NULL DEFAULT 0,
  locked_until timestamptz,
  session_version integer NOT NULL DEFAULT 1,
  approved_at timestamptz,
  approved_by text,
  rejected_at timestamptz,
  rejected_by text,
  rejection_reason text,
  suspended_at timestamptz,
  suspended_by text,
  last_login_at timestamptz,
  -- Room for future fields (ID card, signature, committees ...) without new columns
  extra jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS executive_members_mobile_key ON public.executive_members (mobile);
CREATE UNIQUE INDEX IF NOT EXISTS executive_members_serial_key ON public.executive_members (serial_no);
CREATE INDEX IF NOT EXISTS executive_members_status_idx ON public.executive_members (status);

-- ---------------------------------------------------------------------
-- 2. Notice board
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.executive_notices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL CHECK (char_length(title) BETWEEN 2 AND 200),
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 8000),
  category text NOT NULL DEFAULT 'notice'
    CHECK (category IN ('notice','announcement','instruction','meeting','internal')),
  meeting_at timestamptz,
  meeting_place text,
  pinned boolean NOT NULL DEFAULT false,
  published boolean NOT NULL DEFAULT true,
  created_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS executive_notices_created_idx ON public.executive_notices (created_at DESC);

-- ---------------------------------------------------------------------
-- 3. Advice & suggestions
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.executive_advice_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL CHECK (char_length(title) BETWEEN 2 AND 200),
  description text NOT NULL CHECK (char_length(description) BETWEEN 1 AND 6000),
  deadline date,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','closed')),
  created_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.executive_advice_responses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid REFERENCES public.executive_advice_requests(id) ON DELETE SET NULL,
  member_id uuid REFERENCES public.executive_members(id) ON DELETE SET NULL,
  member_name text NOT NULL,
  kind text NOT NULL DEFAULT 'advice' CHECK (kind IN ('advice','opinion','proposal')),
  title text,
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 6000),
  status text NOT NULL DEFAULT 'submitted'
    CHECK (status IN ('submitted','under_review','accepted','declined','implemented')),
  admin_note text,
  reviewed_by text,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS executive_advice_responses_member_idx ON public.executive_advice_responses (member_id);

-- ---------------------------------------------------------------------
-- 4. Tasks
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.executive_tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL CHECK (char_length(title) BETWEEN 2 AND 200),
  description text NOT NULL DEFAULT '' CHECK (char_length(description) <= 6000),
  priority text NOT NULL DEFAULT 'normal' CHECK (priority IN ('low','normal','high','urgent')),
  due_date date,
  created_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.executive_task_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id uuid NOT NULL REFERENCES public.executive_tasks(id) ON DELETE CASCADE,
  member_id uuid NOT NULL REFERENCES public.executive_members(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'assigned'
    CHECK (status IN ('assigned','accepted','in_progress','submitted','completed','returned')),
  progress integer NOT NULL DEFAULT 0 CHECK (progress BETWEEN 0 AND 100),
  completion_report text,
  admin_note text,
  accepted_at timestamptz,
  submitted_at timestamptz,
  completed_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (task_id, member_id)
);
CREATE INDEX IF NOT EXISTS executive_task_assignments_member_idx ON public.executive_task_assignments (member_id);

CREATE TABLE IF NOT EXISTS public.executive_task_updates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  assignment_id uuid NOT NULL REFERENCES public.executive_task_assignments(id) ON DELETE CASCADE,
  author_type text NOT NULL CHECK (author_type IN ('member','admin')),
  author_label text NOT NULL,
  progress integer CHECK (progress BETWEEN 0 AND 100),
  note text NOT NULL DEFAULT '' CHECK (char_length(note) <= 6000),
  attachments jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS executive_task_updates_assignment_idx ON public.executive_task_updates (assignment_id, created_at);

-- ---------------------------------------------------------------------
-- 5. Activity reports
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.executive_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  member_id uuid REFERENCES public.executive_members(id) ON DELETE SET NULL,
  member_name text NOT NULL,
  title text NOT NULL CHECK (char_length(title) BETWEEN 2 AND 200),
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 10000),
  activity_date date,
  attachments jsonb NOT NULL DEFAULT '[]'::jsonb,
  status text NOT NULL DEFAULT 'submitted'
    CHECK (status IN ('submitted','reviewed','needs_changes','accepted')),
  admin_note text,
  reviewed_by text,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS executive_reports_member_idx ON public.executive_reports (member_id, created_at DESC);

-- ---------------------------------------------------------------------
-- 6. Communication (one thread per member with the admin team)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.executive_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  member_id uuid NOT NULL REFERENCES public.executive_members(id) ON DELETE CASCADE,
  sender_type text NOT NULL CHECK (sender_type IN ('member','admin')),
  sender_label text NOT NULL,
  subject text,
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 4000),
  important boolean NOT NULL DEFAULT false,
  task_id uuid REFERENCES public.executive_tasks(id) ON DELETE SET NULL,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS executive_messages_member_idx ON public.executive_messages (member_id, created_at);

-- ---------------------------------------------------------------------
-- 7. Financial requests with mandatory multi-approval
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.executive_financial_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL CHECK (char_length(title) BETWEEN 2 AND 200),
  purpose text NOT NULL DEFAULT '' CHECK (char_length(purpose) <= 4000),
  amount numeric(14,2) NOT NULL CHECK (amount > 0 AND amount <= 100000000),
  requested_by_type text NOT NULL CHECK (requested_by_type IN ('admin','member')),
  requested_by text NOT NULL,
  requested_by_label text NOT NULL,
  required_approvals integer NOT NULL DEFAULT 2 CHECK (required_approvals BETWEEN 2 AND 10),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  decided_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.executive_financial_approvals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL REFERENCES public.executive_financial_requests(id) ON DELETE CASCADE,
  approver text NOT NULL,
  decision text NOT NULL CHECK (decision IN ('approve','reject')),
  note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (request_id, approver)
);

-- Recalculate request status after every decision; the requester can never approve their own request.
CREATE OR REPLACE FUNCTION public.executive_financial_apply_decision()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  req public.executive_financial_requests%ROWTYPE;
  approve_count integer;
BEGIN
  SELECT * INTO req FROM public.executive_financial_requests WHERE id = NEW.request_id FOR UPDATE;
  IF req.status <> 'pending' THEN
    RAISE EXCEPTION 'financial request already decided';
  END IF;
  IF lower(req.requested_by) = lower(NEW.approver) THEN
    RAISE EXCEPTION 'requester cannot approve own financial request';
  END IF;
  IF NEW.decision = 'reject' THEN
    UPDATE public.executive_financial_requests SET status = 'rejected', decided_at = now() WHERE id = req.id;
  ELSE
    SELECT count(*) INTO approve_count FROM public.executive_financial_approvals
      WHERE request_id = req.id AND decision = 'approve';
    IF approve_count >= req.required_approvals THEN
      UPDATE public.executive_financial_requests SET status = 'approved', decided_at = now() WHERE id = req.id;
    END IF;
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS executive_financial_apply_decision ON public.executive_financial_approvals;
CREATE TRIGGER executive_financial_apply_decision
  AFTER INSERT ON public.executive_financial_approvals
  FOR EACH ROW EXECUTE FUNCTION public.executive_financial_apply_decision();

CREATE OR REPLACE FUNCTION public.executive_financial_approvals_immutable()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'financial approvals cannot be changed or deleted';
END $$;

DROP TRIGGER IF EXISTS executive_financial_approvals_immutable ON public.executive_financial_approvals;
CREATE TRIGGER executive_financial_approvals_immutable
  BEFORE UPDATE OR DELETE ON public.executive_financial_approvals
  FOR EACH ROW EXECUTE FUNCTION public.executive_financial_approvals_immutable();

-- ---------------------------------------------------------------------
-- 8. Append-only audit log
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.executive_audit_log (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor_type text NOT NULL CHECK (actor_type IN ('admin','member','public','system')),
  actor_id text,
  actor_label text,
  action text NOT NULL,
  target_type text,
  target_id text,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  ip_hash text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS executive_audit_log_created_idx ON public.executive_audit_log (created_at DESC);
CREATE INDEX IF NOT EXISTS executive_audit_log_target_idx ON public.executive_audit_log (target_type, target_id);

CREATE OR REPLACE FUNCTION public.executive_audit_log_append_only()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'executive_audit_log is append-only';
END $$;

DROP TRIGGER IF EXISTS executive_audit_log_no_update ON public.executive_audit_log;
CREATE TRIGGER executive_audit_log_no_update
  BEFORE UPDATE OR DELETE ON public.executive_audit_log
  FOR EACH ROW EXECUTE FUNCTION public.executive_audit_log_append_only();

DROP TRIGGER IF EXISTS executive_audit_log_no_truncate ON public.executive_audit_log;
CREATE TRIGGER executive_audit_log_no_truncate
  BEFORE TRUNCATE ON public.executive_audit_log
  FOR EACH STATEMENT EXECUTE FUNCTION public.executive_audit_log_append_only();

-- ---------------------------------------------------------------------
-- 9. Server-side rate limiting for login / verification
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.executive_rate_limits (
  key text PRIMARY KEY,
  hits integer NOT NULL DEFAULT 0,
  window_start timestamptz NOT NULL DEFAULT now()
);

-- Returns true while the caller is within the limit.
CREATE OR REPLACE FUNCTION public.executive_rate_hit(p_key text, p_limit integer, p_window_seconds integer)
RETURNS boolean LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  current_hits integer;
BEGIN
  INSERT INTO public.executive_rate_limits AS r (key, hits, window_start)
  VALUES (p_key, 1, now())
  ON CONFLICT (key) DO UPDATE SET
    hits = CASE WHEN r.window_start < now() - make_interval(secs => p_window_seconds) THEN 1 ELSE r.hits + 1 END,
    window_start = CASE WHEN r.window_start < now() - make_interval(secs => p_window_seconds) THEN now() ELSE r.window_start END
  RETURNING hits INTO current_hits;
  RETURN current_hits <= p_limit;
END $$;

-- ---------------------------------------------------------------------
-- 10. updated_at helper
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.executive_touch_updated_at()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS executive_members_touch ON public.executive_members;
CREATE TRIGGER executive_members_touch BEFORE UPDATE ON public.executive_members
  FOR EACH ROW EXECUTE FUNCTION public.executive_touch_updated_at();
DROP TRIGGER IF EXISTS executive_notices_touch ON public.executive_notices;
CREATE TRIGGER executive_notices_touch BEFORE UPDATE ON public.executive_notices
  FOR EACH ROW EXECUTE FUNCTION public.executive_touch_updated_at();
DROP TRIGGER IF EXISTS executive_advice_requests_touch ON public.executive_advice_requests;
CREATE TRIGGER executive_advice_requests_touch BEFORE UPDATE ON public.executive_advice_requests
  FOR EACH ROW EXECUTE FUNCTION public.executive_touch_updated_at();
DROP TRIGGER IF EXISTS executive_task_assignments_touch ON public.executive_task_assignments;
CREATE TRIGGER executive_task_assignments_touch BEFORE UPDATE ON public.executive_task_assignments
  FOR EACH ROW EXECUTE FUNCTION public.executive_touch_updated_at();

-- ---------------------------------------------------------------------
-- 11. Lock everything down to the server (service role) only
-- ---------------------------------------------------------------------
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'executive_members','executive_notices','executive_advice_requests','executive_advice_responses',
    'executive_tasks','executive_task_assignments','executive_task_updates','executive_reports',
    'executive_messages','executive_financial_requests','executive_financial_approvals',
    'executive_audit_log','executive_rate_limits'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC', t);
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
      EXECUTE format('REVOKE ALL ON TABLE public.%I FROM anon', t);
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
      EXECUTE format('REVOKE ALL ON TABLE public.%I FROM authenticated', t);
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
      EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.%I TO service_role', t);
    END IF;
  END LOOP;
END $$;

-- The audit log must stay append-only even for the server key.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    REVOKE UPDATE, DELETE, TRUNCATE ON TABLE public.executive_audit_log FROM service_role;
    REVOKE UPDATE, DELETE, TRUNCATE ON TABLE public.executive_financial_approvals FROM service_role;
  END IF;
END $$;

-- service_role bypasses RLS in Supabase; FORCE RLS above applies to table owners.
-- Explicit service_role policies keep the API working if BYPASSRLS is ever removed.
DO $$
DECLARE
  t text;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    FOREACH t IN ARRAY ARRAY[
      'executive_members','executive_notices','executive_advice_requests','executive_advice_responses',
      'executive_tasks','executive_task_assignments','executive_task_updates','executive_reports',
      'executive_messages','executive_financial_requests','executive_financial_approvals',
      'executive_audit_log','executive_rate_limits'
    ] LOOP
      EXECUTE format('DROP POLICY IF EXISTS "Server API full access" ON public.%I', t);
      EXECUTE format('CREATE POLICY "Server API full access" ON public.%I AS PERMISSIVE FOR ALL TO service_role USING (true) WITH CHECK (true)', t);
    END LOOP;
  END IF;
END $$;

REVOKE ALL ON FUNCTION public.executive_rate_hit(text, integer, integer) FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON FUNCTION public.executive_rate_hit(text, integer, integer) FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON FUNCTION public.executive_rate_hit(text, integer, integer) FROM authenticated;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    GRANT EXECUTE ON FUNCTION public.executive_rate_hit(text, integer, integer) TO service_role;
  END IF;
END $$;

-- ---------------------------------------------------------------------
-- 12. Storage buckets: private evidence files + public profile photos
-- ---------------------------------------------------------------------
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'storage' AND table_name = 'buckets') THEN
    INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    VALUES ('executive-files', 'executive-files', false, 3145728,
            ARRAY['image/png','image/jpeg','image/webp','application/pdf'])
    ON CONFLICT (id) DO UPDATE SET public = false,
      file_size_limit = EXCLUDED.file_size_limit,
      allowed_mime_types = EXCLUDED.allowed_mime_types;

    -- Public bucket for member profile photos shown on the public directory.
    -- Uploads happen only through the server API (no storage.objects policies for anon).
    INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    VALUES ('executive-photos', 'executive-photos', true, 1048576,
            ARRAY['image/png','image/jpeg','image/webp'])
    ON CONFLICT (id) DO UPDATE SET public = true,
      file_size_limit = EXCLUDED.file_size_limit,
      allowed_mime_types = EXCLUDED.allowed_mime_types;
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';
