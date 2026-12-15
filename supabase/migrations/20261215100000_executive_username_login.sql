-- =====================================================================
-- Executive Member System v2: admin-issued username + temporary password
--
-- * Additive and safe to run more than once. Nothing is dropped or deleted.
-- * Executive members no longer self-register with mobile verification.
--   The admin creates the account, gives a username and a temporary
--   password; the member must set their own password on first login.
-- * Existing rows are kept. Their old status is stored in
--   extra->>'legacy_status' before being mapped:
--     approved                       -> active   (password kept)
--     pending_* / rejected           -> inactive (admin activates + issues password)
--     suspended                      -> suspended
-- * Every existing member without a username gets member<serial_no>.
-- * An active member whose old "login" switch was off becomes inactive.
-- Run AFTER 20261215000000_executive_member_system.sql.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Member columns
-- ---------------------------------------------------------------------
ALTER TABLE public.executive_members
  ADD COLUMN IF NOT EXISTS username text,
  ADD COLUMN IF NOT EXISTS address text,
  ADD COLUMN IF NOT EXISTS committee text,
  ADD COLUMN IF NOT EXISTS term_label text,
  ADD COLUMN IF NOT EXISTS full_name_en text,
  ADD COLUMN IF NOT EXISTS father_name_en text,
  ADD COLUMN IF NOT EXISTS designation_en text,
  ADD COLUMN IF NOT EXISTS area_en text,
  ADD COLUMN IF NOT EXISTS must_change_password boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS temp_password_expires_at timestamptz,
  ADD COLUMN IF NOT EXISTS password_changed_at timestamptz,
  ADD COLUMN IF NOT EXISTS notices_seen_at timestamptz;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'executive_members_username_format') THEN
    ALTER TABLE public.executive_members
      ADD CONSTRAINT executive_members_username_format
      CHECK (username IS NULL OR username ~ '^[a-z0-9][a-z0-9._-]{2,31}$') NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'executive_members_text_lengths') THEN
    ALTER TABLE public.executive_members
      ADD CONSTRAINT executive_members_text_lengths CHECK (
        coalesce(char_length(address), 0) <= 300 AND coalesce(char_length(committee), 0) <= 120
        AND coalesce(char_length(term_label), 0) <= 60 AND coalesce(char_length(full_name_en), 0) <= 120
        AND coalesce(char_length(father_name_en), 0) <= 120 AND coalesce(char_length(designation_en), 0) <= 120
        AND coalesce(char_length(area_en), 0) <= 120
      ) NOT VALID;
  END IF;
END $$;

-- Status: add active / inactive. Old values stay allowed so nothing written
-- by the previous deployment can fail while the new code rolls out.
ALTER TABLE public.executive_members DROP CONSTRAINT IF EXISTS executive_members_status_check;
ALTER TABLE public.executive_members ADD CONSTRAINT executive_members_status_check CHECK (
  status IN ('active','inactive','suspended','pending_verification','pending_approval','approved','rejected')
);
ALTER TABLE public.executive_members ALTER COLUMN status SET DEFAULT 'active';

-- Usernames for existing members (serial_no is unique, so member<serial> is unique).
UPDATE public.executive_members
   SET username = 'member' || serial_no
 WHERE username IS NULL;

-- Map legacy statuses (only rows still on an old value; re-running is a no-op).
UPDATE public.executive_members
   SET extra = coalesce(extra, '{}'::jsonb) || jsonb_build_object('legacy_status', status),
       status = CASE WHEN status = 'approved' THEN 'active' ELSE 'inactive' END
 WHERE status IN ('approved','pending_verification','pending_approval','rejected');

-- The old separate "login on/off" switch is folded into the status: an active
-- member whose login was switched off becomes inactive (admin can re-activate).
UPDATE public.executive_members
   SET extra = coalesce(extra, '{}'::jsonb) || jsonb_build_object('legacy_login_disabled', true),
       status = 'inactive',
       login_enabled = true
 WHERE status = 'active' AND login_enabled = false;

-- Members suspended under the old flow remember an old status to return to.
UPDATE public.executive_members
   SET extra = jsonb_set(extra, '{status_before_suspension}',
         to_jsonb(CASE WHEN extra->>'status_before_suspension' = 'approved' THEN 'active' ELSE 'inactive' END))
 WHERE status = 'suspended'
   AND extra->>'status_before_suspension' IN ('approved','pending_verification','pending_approval','rejected');

CREATE UNIQUE INDEX IF NOT EXISTS executive_members_username_key ON public.executive_members (lower(username));
CREATE INDEX IF NOT EXISTS executive_members_designation_idx ON public.executive_members (designation);
CREATE INDEX IF NOT EXISTS executive_members_committee_idx ON public.executive_members (committee);

ALTER TABLE public.executive_members VALIDATE CONSTRAINT executive_members_username_format;
ALTER TABLE public.executive_members VALIDATE CONSTRAINT executive_members_text_lengths;

-- ---------------------------------------------------------------------
-- 2. Tasks: members may decline a new task
-- ---------------------------------------------------------------------
ALTER TABLE public.executive_task_assignments
  ADD COLUMN IF NOT EXISTS decline_reason text,
  ADD COLUMN IF NOT EXISTS declined_at timestamptz;
ALTER TABLE public.executive_task_assignments DROP CONSTRAINT IF EXISTS executive_task_assignments_status_check;
ALTER TABLE public.executive_task_assignments ADD CONSTRAINT executive_task_assignments_status_check CHECK (
  status IN ('assigned','accepted','declined','in_progress','submitted','completed','returned')
);

-- ---------------------------------------------------------------------
-- 3. Messages: type of message (notice, task, reminder, complaint ...)
-- ---------------------------------------------------------------------
ALTER TABLE public.executive_messages
  ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'personal';
ALTER TABLE public.executive_messages DROP CONSTRAINT IF EXISTS executive_messages_kind_check;
ALTER TABLE public.executive_messages ADD CONSTRAINT executive_messages_kind_check CHECK (
  kind IN ('personal','announcement','notice','task','reminder','suggestion','complaint','general')
);
CREATE INDEX IF NOT EXISTS executive_messages_unread_idx ON public.executive_messages (member_id, sender_type) WHERE read_at IS NULL;

-- ---------------------------------------------------------------------
-- 4. Login history (successful and failed sign-ins)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.executive_login_history (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  member_id uuid REFERENCES public.executive_members(id) ON DELETE CASCADE,
  username text,
  success boolean NOT NULL,
  reason text,
  ip_hash text,
  user_agent text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS executive_login_history_member_idx ON public.executive_login_history (member_id, created_at DESC);
CREATE INDEX IF NOT EXISTS executive_login_history_created_idx ON public.executive_login_history (created_at DESC);

-- ---------------------------------------------------------------------
-- 5. Lock the new table down to the server API (same model as v1)
-- ---------------------------------------------------------------------
ALTER TABLE public.executive_login_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.executive_login_history FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.executive_login_history FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON TABLE public.executive_login_history FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON TABLE public.executive_login_history FROM authenticated;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    GRANT SELECT, INSERT, DELETE ON TABLE public.executive_login_history TO service_role;
    GRANT USAGE ON SEQUENCE public.executive_login_history_id_seq TO service_role;
    DROP POLICY IF EXISTS "Server API full access" ON public.executive_login_history;
    CREATE POLICY "Server API full access" ON public.executive_login_history
      AS PERMISSIVE FOR ALL TO service_role USING (true) WITH CHECK (true);
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';
