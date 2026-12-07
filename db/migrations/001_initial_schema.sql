-- CENTRA Phase 3A Single-Owner PostgreSQL 15+ Schema & Hardened Security
-- Target: Supabase PostgreSQL (ap-southeast-1) / PostgreSQL 15+
-- Sole-owner workspace (owner allowlist populated during Phase 3B auth bootstrap)
-- No plaintext AI context stored in consent previews; USD & KHR minor units only.
-- Uses IF NOT EXISTS / OR REPLACE / DROP ... IF EXISTS creation guards where supported.

BEGIN;

-- Require PostgreSQL 15+ (required for column-specific ON DELETE SET NULL (col) and security_invoker views)
DO $$
BEGIN
  IF current_setting('server_version_num')::int < 150000 THEN
    RAISE EXCEPTION 'CENTRA schema requires PostgreSQL 15+ (found server_version_num=%)',
      current_setting('server_version_num');
  END IF;
END $$;

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ============================================================================
-- 1. Private Security Schema & Non-Circular Single-Owner Allowlist
-- ============================================================================
CREATE SCHEMA IF NOT EXISTS private;

REVOKE ALL ON SCHEMA private FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA private TO authenticated;

-- Note: ENABLE ROW LEVEL SECURITY + REVOKE ALL (without FORCE ROW LEVEL SECURITY)
-- blocks all access from PUBLIC, anon, and authenticated while ensuring the migration
-- owner and SECURITY DEFINER function private.is_sole_owner() work across both
-- Supabase postgres (BYPASSRLS) and non-BYPASSRLS PostgreSQL test roles.
CREATE TABLE IF NOT EXISTS private.owner_identity (
  singleton_slot SMALLINT PRIMARY KEY DEFAULT 1 CHECK (singleton_slot = 1),
  auth_uid UUID NOT NULL UNIQUE,
  owner_email TEXT NOT NULL UNIQUE CHECK (lower(btrim(owner_email)) = owner_email AND btrim(owner_email) <> ''),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE private.owner_identity ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE private.owner_identity FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.set_updated_at() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_owner_identity_updated_at ON private.owner_identity;
CREATE TRIGGER trg_owner_identity_updated_at
  BEFORE UPDATE ON private.owner_identity
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();

CREATE OR REPLACE FUNCTION private.is_sole_owner()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT auth.uid() IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM private.owner_identity oi
      WHERE oi.singleton_slot = 1
        AND oi.auth_uid = auth.uid()
    );
$$;

REVOKE ALL ON FUNCTION private.is_sole_owner() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.is_sole_owner() TO authenticated;

-- ============================================================================
-- 2. Owner Profile & Data Migration Tracking
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.owner_profile (
  owner_id UUID PRIMARY KEY REFERENCES private.owner_identity(auth_uid) ON DELETE CASCADE,
  email TEXT NOT NULL UNIQUE CHECK (lower(btrim(email)) = email AND btrim(email) <> ''),
  display_name TEXT NOT NULL DEFAULT 'Alex Mercer',
  role_label TEXT NOT NULL DEFAULT 'Personal Workspace',
  theme TEXT NOT NULL DEFAULT 'light' CHECK (theme IN ('light', 'dark')),
  default_currency TEXT NOT NULL DEFAULT 'USD' CHECK (default_currency IN ('USD', 'KHR')),
  week_starts_on_monday BOOLEAN NOT NULL DEFAULT TRUE,
  ai_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS trg_owner_profile_updated_at ON public.owner_profile;
CREATE TRIGGER trg_owner_profile_updated_at
  BEFORE UPDATE ON public.owner_profile
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();

CREATE TABLE IF NOT EXISTS public.migration_batches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES public.owner_profile(owner_id) ON DELETE CASCADE,
  source_version INTEGER NOT NULL CHECK (source_version IN (1, 2)),
  storage_key TEXT NOT NULL DEFAULT 'centra_state_v2' CHECK (btrim(storage_key) <> ''),
  payload_checksum TEXT NOT NULL CHECK (payload_checksum ~ '^[0-9a-f]{64}$'),
  record_counts JSONB NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(record_counts) = 'object'),
  status TEXT NOT NULL DEFAULT 'verified' CHECK (status IN ('verified', 'committed', 'rolled_back')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_migration_batches_owner_id UNIQUE (owner_id, id)
);

CREATE INDEX IF NOT EXISTS idx_migration_batches_owner_created
  ON public.migration_batches (owner_id, created_at DESC);

DROP TRIGGER IF EXISTS trg_migration_batches_updated_at ON public.migration_batches;
CREATE TRIGGER trg_migration_batches_updated_at
  BEFORE UPDATE ON public.migration_batches
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();

-- ============================================================================
-- 3. Academic Hub (Subjects & Assignments)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.academic_subjects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES public.owner_profile(owner_id) ON DELETE CASCADE,
  migration_batch_id UUID,
  client_external_id TEXT,
  code TEXT NOT NULL CHECK (btrim(code) <> ''),
  title TEXT NOT NULL CHECK (btrim(title) <> ''),
  instructor TEXT NOT NULL DEFAULT '',
  credits INTEGER NOT NULL DEFAULT 3 CHECK (credits >= 0),
  current_grade TEXT NOT NULL DEFAULT '',
  schedule_text TEXT NOT NULL DEFAULT '',
  next_deliverable TEXT NOT NULL DEFAULT '',
  next_due_date DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_academic_subjects_owner_id UNIQUE (owner_id, id),
  CONSTRAINT fk_academic_subjects_batch
    FOREIGN KEY (owner_id, migration_batch_id)
    REFERENCES public.migration_batches(owner_id, id)
    ON DELETE SET NULL (migration_batch_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_academic_subjects_owner_ext_id
  ON public.academic_subjects (owner_id, client_external_id)
  WHERE client_external_id IS NOT NULL;

DROP TRIGGER IF EXISTS trg_academic_subjects_updated_at ON public.academic_subjects;
CREATE TRIGGER trg_academic_subjects_updated_at
  BEFORE UPDATE ON public.academic_subjects
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();

CREATE TABLE IF NOT EXISTS public.assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES public.owner_profile(owner_id) ON DELETE CASCADE,
  subject_id UUID NOT NULL,
  migration_batch_id UUID,
  client_external_id TEXT,
  title TEXT NOT NULL CHECK (btrim(title) <> ''),
  due_date DATE NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'submitted', 'graded')),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_assignments_owner_id UNIQUE (owner_id, id),
  CONSTRAINT fk_assignments_subject
    FOREIGN KEY (owner_id, subject_id)
    REFERENCES public.academic_subjects(owner_id, id)
    ON DELETE CASCADE,
  CONSTRAINT fk_assignments_batch
    FOREIGN KEY (owner_id, migration_batch_id)
    REFERENCES public.migration_batches(owner_id, id)
    ON DELETE SET NULL (migration_batch_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_assignments_owner_ext_id
  ON public.assignments (owner_id, client_external_id)
  WHERE client_external_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_assignments_owner_due
  ON public.assignments (owner_id, subject_id, due_date);

DROP TRIGGER IF EXISTS trg_assignments_updated_at ON public.assignments;
CREATE TRIGGER trg_assignments_updated_at
  BEFORE UPDATE ON public.assignments
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();

-- ============================================================================
-- 4. Personal Projects, Tasks & Project Tasks
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.personal_projects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES public.owner_profile(owner_id) ON DELETE CASCADE,
  migration_batch_id UUID,
  client_external_id TEXT,
  name TEXT NOT NULL CHECK (btrim(name) <> ''),
  description TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'Active' CHECK (status IN ('Active', 'Planning', 'On Hold', 'Completed')),
  progress INTEGER NOT NULL DEFAULT 0 CHECK (progress >= 0 AND progress <= 100),
  deadline DATE NOT NULL,
  area TEXT NOT NULL DEFAULT 'Personal',
  updated_date DATE NOT NULL DEFAULT CURRENT_DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_personal_projects_owner_id UNIQUE (owner_id, id),
  CONSTRAINT fk_personal_projects_batch
    FOREIGN KEY (owner_id, migration_batch_id)
    REFERENCES public.migration_batches(owner_id, id)
    ON DELETE SET NULL (migration_batch_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_personal_projects_owner_ext_id
  ON public.personal_projects (owner_id, client_external_id)
  WHERE client_external_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_personal_projects_owner_deadline
  ON public.personal_projects (owner_id, status, deadline);

DROP TRIGGER IF EXISTS trg_personal_projects_updated_at ON public.personal_projects;
CREATE TRIGGER trg_personal_projects_updated_at
  BEFORE UPDATE ON public.personal_projects
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();

CREATE TABLE IF NOT EXISTS public.tasks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES public.owner_profile(owner_id) ON DELETE CASCADE,
  migration_batch_id UUID,
  client_external_id TEXT,
  title TEXT NOT NULL CHECK (btrim(title) <> ''),
  notes TEXT,
  completed BOOLEAN NOT NULL DEFAULT FALSE,
  priority TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high')),
  due_date DATE NOT NULL,
  category TEXT NOT NULL DEFAULT 'Personal' CHECK (category IN ('Personal', 'Work', 'Academic', 'Finance', 'Health')),
  created_date DATE NOT NULL DEFAULT CURRENT_DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_tasks_owner_id UNIQUE (owner_id, id),
  CONSTRAINT fk_tasks_batch
    FOREIGN KEY (owner_id, migration_batch_id)
    REFERENCES public.migration_batches(owner_id, id)
    ON DELETE SET NULL (migration_batch_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_tasks_owner_ext_id
  ON public.tasks (owner_id, client_external_id)
  WHERE client_external_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_tasks_owner_due
  ON public.tasks (owner_id, completed, due_date);

DROP TRIGGER IF EXISTS trg_tasks_updated_at ON public.tasks;
CREATE TRIGGER trg_tasks_updated_at
  BEFORE UPDATE ON public.tasks
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();

CREATE TABLE IF NOT EXISTS public.project_tasks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES public.owner_profile(owner_id) ON DELETE CASCADE,
  project_id UUID NOT NULL,
  task_id UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_project_tasks_owner_id UNIQUE (owner_id, id),
  CONSTRAINT uq_project_tasks_task UNIQUE (owner_id, task_id),
  CONSTRAINT uq_project_tasks_pair UNIQUE (owner_id, project_id, task_id),
  CONSTRAINT fk_project_tasks_project
    FOREIGN KEY (owner_id, project_id)
    REFERENCES public.personal_projects(owner_id, id)
    ON DELETE CASCADE,
  CONSTRAINT fk_project_tasks_task
    FOREIGN KEY (owner_id, task_id)
    REFERENCES public.tasks(owner_id, id)
    ON DELETE CASCADE
);

-- ============================================================================
-- 5. Calendar Events
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.calendar_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES public.owner_profile(owner_id) ON DELETE CASCADE,
  migration_batch_id UUID,
  client_external_id TEXT,
  title TEXT NOT NULL CHECK (btrim(title) <> ''),
  event_date DATE NOT NULL,
  start_time TIME NOT NULL,
  end_time TIME NOT NULL,
  location TEXT,
  category TEXT NOT NULL DEFAULT 'Deep Work' CHECK (category IN ('Deep Work', 'Academic', 'Meeting', 'Personal')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_calendar_events_owner_id UNIQUE (owner_id, id),
  CONSTRAINT fk_calendar_events_batch
    FOREIGN KEY (owner_id, migration_batch_id)
    REFERENCES public.migration_batches(owner_id, id)
    ON DELETE SET NULL (migration_batch_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_calendar_events_owner_ext_id
  ON public.calendar_events (owner_id, client_external_id)
  WHERE client_external_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_calendar_events_owner_date
  ON public.calendar_events (owner_id, event_date, start_time);

DROP TRIGGER IF EXISTS trg_calendar_events_updated_at ON public.calendar_events;
CREATE TRIGGER trg_calendar_events_updated_at
  BEFORE UPDATE ON public.calendar_events
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();

-- ============================================================================
-- 6. Finance & Cambodia Currency (USD cents / KHR whole Riel integer minor units)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.income_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES public.owner_profile(owner_id) ON DELETE CASCADE,
  migration_batch_id UUID,
  client_external_id TEXT,
  title TEXT NOT NULL CHECK (btrim(title) <> ''),
  amount_minor BIGINT NOT NULL CHECK (amount_minor > 0),
  currency TEXT NOT NULL DEFAULT 'USD' CHECK (currency IN ('USD', 'KHR')),
  category TEXT NOT NULL DEFAULT 'Income' CHECK (category = 'Income'),
  received_date DATE NOT NULL,
  account TEXT NOT NULL DEFAULT 'Checking',
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_income_records_owner_id UNIQUE (owner_id, id),
  CONSTRAINT fk_income_records_batch
    FOREIGN KEY (owner_id, migration_batch_id)
    REFERENCES public.migration_batches(owner_id, id)
    ON DELETE SET NULL (migration_batch_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_income_records_owner_ext_id
  ON public.income_records (owner_id, client_external_id)
  WHERE client_external_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_income_records_owner_currency_date
  ON public.income_records (owner_id, currency, received_date DESC);

DROP TRIGGER IF EXISTS trg_income_records_updated_at ON public.income_records;
CREATE TRIGGER trg_income_records_updated_at
  BEFORE UPDATE ON public.income_records
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();

CREATE TABLE IF NOT EXISTS public.expenses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES public.owner_profile(owner_id) ON DELETE CASCADE,
  migration_batch_id UUID,
  client_external_id TEXT,
  title TEXT NOT NULL CHECK (btrim(title) <> ''),
  amount_minor BIGINT NOT NULL CHECK (amount_minor > 0),
  currency TEXT NOT NULL DEFAULT 'USD' CHECK (currency IN ('USD', 'KHR')),
  category TEXT NOT NULL CHECK (category IN ('Housing', 'Food & Dining', 'Transport', 'Software & Tools', 'Books & Study', 'Health', 'Other')),
  spent_date DATE NOT NULL,
  account TEXT NOT NULL DEFAULT 'Checking',
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_expenses_owner_id UNIQUE (owner_id, id),
  CONSTRAINT fk_expenses_batch
    FOREIGN KEY (owner_id, migration_batch_id)
    REFERENCES public.migration_batches(owner_id, id)
    ON DELETE SET NULL (migration_batch_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_expenses_owner_ext_id
  ON public.expenses (owner_id, client_external_id)
  WHERE client_external_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_expenses_owner_currency_date
  ON public.expenses (owner_id, currency, spent_date DESC);

DROP TRIGGER IF EXISTS trg_expenses_updated_at ON public.expenses;
CREATE TRIGGER trg_expenses_updated_at
  BEFORE UPDATE ON public.expenses
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();

CREATE TABLE IF NOT EXISTS public.budgets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES public.owner_profile(owner_id) ON DELETE CASCADE,
  migration_batch_id UUID,
  category TEXT NOT NULL CHECK (category IN ('Housing', 'Food & Dining', 'Transport', 'Software & Tools', 'Books & Study', 'Health', 'Other')),
  currency TEXT NOT NULL DEFAULT 'USD' CHECK (currency IN ('USD', 'KHR')),
  monthly_limit_minor BIGINT NOT NULL CHECK (monthly_limit_minor >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_budgets_owner_id UNIQUE (owner_id, id),
  CONSTRAINT uq_budgets_owner_category_currency UNIQUE (owner_id, category, currency),
  CONSTRAINT fk_budgets_batch
    FOREIGN KEY (owner_id, migration_batch_id)
    REFERENCES public.migration_batches(owner_id, id)
    ON DELETE SET NULL (migration_batch_id)
);

DROP TRIGGER IF EXISTS trg_budgets_updated_at ON public.budgets;
CREATE TRIGGER trg_budgets_updated_at
  BEFORE UPDATE ON public.budgets
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();

-- ============================================================================
-- 7. Allowance Tracker (Sources, Scheduled & Manual Records, History Preservation)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.allowance_sources (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES public.owner_profile(owner_id) ON DELETE CASCADE,
  migration_batch_id UUID,
  client_external_id TEXT,
  name TEXT NOT NULL CHECK (btrim(name) <> ''),
  amount_minor BIGINT NOT NULL CHECK (amount_minor > 0),
  currency TEXT NOT NULL DEFAULT 'USD' CHECK (currency IN ('USD', 'KHR')),
  frequency TEXT NOT NULL CHECK (frequency IN ('daily', 'weekly', 'monthly', 'one_time')),
  start_date DATE NOT NULL,
  end_date DATE,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused')),
  paused_at DATE,
  resumed_from_date DATE,
  notes TEXT,
  created_date DATE NOT NULL DEFAULT CURRENT_DATE,
  updated_date DATE NOT NULL DEFAULT CURRENT_DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_allowance_sources_end_date CHECK (end_date IS NULL OR end_date >= start_date),
  CONSTRAINT chk_allowance_sources_resumed_date CHECK (resumed_from_date IS NULL OR resumed_from_date >= start_date),
  CONSTRAINT uq_allowance_sources_owner_id UNIQUE (owner_id, id),
  CONSTRAINT fk_allowance_sources_batch
    FOREIGN KEY (owner_id, migration_batch_id)
    REFERENCES public.migration_batches(owner_id, id)
    ON DELETE SET NULL (migration_batch_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_allowance_sources_owner_ext_id
  ON public.allowance_sources (owner_id, client_external_id)
  WHERE client_external_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_allowance_sources_owner_status
  ON public.allowance_sources (owner_id, status, currency);

DROP TRIGGER IF EXISTS trg_allowance_sources_updated_at ON public.allowance_sources;
CREATE TRIGGER trg_allowance_sources_updated_at
  BEFORE UPDATE ON public.allowance_sources
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();

CREATE TABLE IF NOT EXISTS public.allowance_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES public.owner_profile(owner_id) ON DELETE CASCADE,
  source_id UUID,
  migration_batch_id UUID,
  client_external_id TEXT,
  source_name_snapshot TEXT NOT NULL CHECK (btrim(source_name_snapshot) <> ''),
  currency TEXT NOT NULL CHECK (currency IN ('USD', 'KHR')),
  period_key TEXT NOT NULL CHECK (btrim(period_key) <> ''),
  scheduled_date DATE NOT NULL,
  expected_amount_minor BIGINT NOT NULL CHECK (expected_amount_minor > 0),
  received_amount_minor BIGINT,
  received_date DATE,
  status TEXT NOT NULL CHECK (status IN ('expected', 'received', 'skipped')),
  is_manual BOOLEAN NOT NULL DEFAULT FALSE,
  notes TEXT,
  created_date DATE NOT NULL DEFAULT CURRENT_DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_allowance_records_owner_id UNIQUE (owner_id, id),
  CONSTRAINT fk_allowance_records_source
    FOREIGN KEY (owner_id, source_id)
    REFERENCES public.allowance_sources(owner_id, id)
    ON DELETE SET NULL (source_id),
  CONSTRAINT fk_allowance_records_batch
    FOREIGN KEY (owner_id, migration_batch_id)
    REFERENCES public.migration_batches(owner_id, id)
    ON DELETE SET NULL (migration_batch_id),
  CONSTRAINT chk_allowance_record_status_payload CHECK (
    (status = 'received'
      AND received_amount_minor IS NOT NULL
      AND received_amount_minor > 0
      AND received_date IS NOT NULL)
    OR
    (status IN ('expected', 'skipped')
      AND received_amount_minor IS NULL
      AND received_date IS NULL)
  ),
  -- Manual entries (including manual expected allowances) always have source_id IS NULL
  -- and any non-empty Stage 1 period_key (deduplicated separately via uq_allowance_records_manual_key).
  -- Scheduled entries must reference a source while status = 'expected'; only historical
  -- ('received' or 'skipped') rows may retain source_id IS NULL after source deletion.
  CONSTRAINT chk_allowance_record_source_invariant CHECK (
    (is_manual = TRUE AND source_id IS NULL)
    OR
    (is_manual = FALSE AND (source_id IS NOT NULL OR status IN ('received', 'skipped')))
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_allowance_records_owner_ext_id
  ON public.allowance_records (owner_id, client_external_id)
  WHERE client_external_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_allowance_records_scheduled_period
  ON public.allowance_records (owner_id, source_id, period_key)
  WHERE is_manual = FALSE AND source_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_allowance_records_manual_key
  ON public.allowance_records (owner_id, period_key)
  WHERE is_manual = TRUE;

CREATE INDEX IF NOT EXISTS idx_allowance_records_owner_status_date
  ON public.allowance_records (owner_id, currency, status, scheduled_date DESC);

DROP TRIGGER IF EXISTS trg_allowance_records_updated_at ON public.allowance_records;
CREATE TRIGGER trg_allowance_records_updated_at
  BEFORE UPDATE ON public.allowance_records
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();

-- When an allowance source is deleted, remove pending unactioned 'expected' rows first;
-- fk_allowance_records_source ON DELETE SET NULL (source_id) then detaches and preserves
-- historical 'received' and 'skipped' records.
CREATE OR REPLACE FUNCTION private.cleanup_expected_allowance_on_source_delete()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  DELETE FROM public.allowance_records
  WHERE owner_id = OLD.owner_id
    AND source_id = OLD.id
    AND status = 'expected';
  RETURN OLD;
END;
$$;

REVOKE ALL ON FUNCTION private.cleanup_expected_allowance_on_source_delete() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_allowance_sources_cleanup_expected ON public.allowance_sources;
CREATE TRIGGER trg_allowance_sources_cleanup_expected
  BEFORE DELETE ON public.allowance_sources
  FOR EACH ROW EXECUTE FUNCTION private.cleanup_expected_allowance_on_source_delete();

-- ============================================================================
-- 8. Universal Inbox & Habits
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.inbox_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES public.owner_profile(owner_id) ON DELETE CASCADE,
  migration_batch_id UUID,
  client_external_id TEXT,
  content TEXT NOT NULL CHECK (btrim(content) <> ''),
  kind TEXT NOT NULL DEFAULT 'idea' CHECK (kind IN ('idea', 'note', 'reminder')),
  status TEXT NOT NULL DEFAULT 'unorganized' CHECK (status IN ('unorganized', 'organized', 'archived')),
  tag TEXT,
  converted_task_id UUID,
  created_date DATE NOT NULL DEFAULT CURRENT_DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_inbox_items_owner_id UNIQUE (owner_id, id),
  CONSTRAINT fk_inbox_items_task
    FOREIGN KEY (owner_id, converted_task_id)
    REFERENCES public.tasks(owner_id, id)
    ON DELETE SET NULL (converted_task_id),
  CONSTRAINT fk_inbox_items_batch
    FOREIGN KEY (owner_id, migration_batch_id)
    REFERENCES public.migration_batches(owner_id, id)
    ON DELETE SET NULL (migration_batch_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_inbox_items_owner_ext_id
  ON public.inbox_items (owner_id, client_external_id)
  WHERE client_external_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_inbox_items_owner_status
  ON public.inbox_items (owner_id, status, created_date DESC);

DROP TRIGGER IF EXISTS trg_inbox_items_updated_at ON public.inbox_items;
CREATE TRIGGER trg_inbox_items_updated_at
  BEFORE UPDATE ON public.inbox_items
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();

CREATE TABLE IF NOT EXISTS public.habits (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES public.owner_profile(owner_id) ON DELETE CASCADE,
  migration_batch_id UUID,
  client_external_id TEXT,
  name TEXT NOT NULL CHECK (btrim(name) <> ''),
  frequency_label TEXT NOT NULL DEFAULT 'Daily',
  target_days_per_week INTEGER NOT NULL DEFAULT 5 CHECK (target_days_per_week >= 1 AND target_days_per_week <= 7),
  archived BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_habits_owner_id UNIQUE (owner_id, id),
  CONSTRAINT fk_habits_batch
    FOREIGN KEY (owner_id, migration_batch_id)
    REFERENCES public.migration_batches(owner_id, id)
    ON DELETE SET NULL (migration_batch_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_habits_owner_ext_id
  ON public.habits (owner_id, client_external_id)
  WHERE client_external_id IS NOT NULL;

DROP TRIGGER IF EXISTS trg_habits_updated_at ON public.habits;
CREATE TRIGGER trg_habits_updated_at
  BEFORE UPDATE ON public.habits
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();

CREATE TABLE IF NOT EXISTS public.habit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES public.owner_profile(owner_id) ON DELETE CASCADE,
  habit_id UUID NOT NULL,
  migration_batch_id UUID,
  completed_date DATE NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_habit_logs_owner_id UNIQUE (owner_id, id),
  CONSTRAINT uq_habit_logs_owner_habit_date UNIQUE (owner_id, habit_id, completed_date),
  CONSTRAINT fk_habit_logs_habit
    FOREIGN KEY (owner_id, habit_id)
    REFERENCES public.habits(owner_id, id)
    ON DELETE CASCADE,
  CONSTRAINT fk_habit_logs_batch
    FOREIGN KEY (owner_id, migration_batch_id)
    REFERENCES public.migration_batches(owner_id, id)
    ON DELETE SET NULL (migration_batch_id)
);

CREATE INDEX IF NOT EXISTS idx_habit_logs_owner_date
  ON public.habit_logs (owner_id, completed_date DESC);

-- ============================================================================
-- 9. AI Consent Previews (Hash/IDs Only, Tamper-Proof), Conversations & Request Logs
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.ai_consent_previews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES public.owner_profile(owner_id) ON DELETE CASCADE,
  model_name TEXT NOT NULL DEFAULT 'gemini-2.5-flash' CHECK (btrim(model_name) <> ''),
  prompt_sha256 TEXT NOT NULL CHECK (prompt_sha256 ~ '^[0-9a-f]{64}$'),
  selected_records JSONB NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(selected_records) = 'array'),
  selected_record_count INTEGER NOT NULL DEFAULT 0 CHECK (selected_record_count >= 0),
  context_sha256 TEXT NOT NULL CHECK (context_sha256 ~ '^[0-9a-f]{64}$'),
  expires_at TIMESTAMPTZ NOT NULL,
  consumed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_ai_consent_previews_expiry CHECK (expires_at > created_at),
  CONSTRAINT chk_ai_consent_previews_count CHECK (selected_record_count = jsonb_array_length(selected_records)),
  CONSTRAINT uq_ai_consent_previews_owner_id UNIQUE (owner_id, id)
);

CREATE INDEX IF NOT EXISTS idx_ai_consent_previews_owner_expires
  ON public.ai_consent_previews (owner_id, expires_at DESC);

-- Enforce immutability of server-issued binding metadata and single-use consumption semantics.
CREATE OR REPLACE FUNCTION private.protect_ai_consent_preview_immutability()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id
    OR NEW.owner_id IS DISTINCT FROM OLD.owner_id
    OR NEW.model_name IS DISTINCT FROM OLD.model_name
    OR NEW.prompt_sha256 IS DISTINCT FROM OLD.prompt_sha256
    OR NEW.selected_records IS DISTINCT FROM OLD.selected_records
    OR NEW.selected_record_count IS DISTINCT FROM OLD.selected_record_count
    OR NEW.context_sha256 IS DISTINCT FROM OLD.context_sha256
    OR NEW.expires_at IS DISTINCT FROM OLD.expires_at
    OR NEW.created_at IS DISTINCT FROM OLD.created_at
  THEN
    RAISE EXCEPTION 'ai_consent_previews binding metadata is immutable after creation';
  END IF;

  IF OLD.consumed_at IS NOT NULL AND NEW.consumed_at IS DISTINCT FROM OLD.consumed_at THEN
    RAISE EXCEPTION 'ai_consent_previews cannot be un-consumed or re-consumed once consumed';
  END IF;

  IF OLD.consumed_at IS NULL AND NEW.consumed_at IS NOT NULL AND NEW.consumed_at > OLD.expires_at THEN
    RAISE EXCEPTION 'ai_consent_previews cannot be consumed after expiration';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.protect_ai_consent_preview_immutability() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_ai_consent_previews_immutable ON public.ai_consent_previews;
CREATE TRIGGER trg_ai_consent_previews_immutable
  BEFORE UPDATE ON public.ai_consent_previews
  FOR EACH ROW EXECUTE FUNCTION private.protect_ai_consent_preview_immutability();

CREATE TABLE IF NOT EXISTS public.ai_conversations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES public.owner_profile(owner_id) ON DELETE CASCADE,
  title TEXT NOT NULL DEFAULT 'Workspace Briefing' CHECK (btrim(title) <> ''),
  model_name TEXT NOT NULL DEFAULT 'gemini-2.5-flash' CHECK (btrim(model_name) <> ''),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_ai_conversations_owner_id UNIQUE (owner_id, id)
);

DROP TRIGGER IF EXISTS trg_ai_conversations_updated_at ON public.ai_conversations;
CREATE TRIGGER trg_ai_conversations_updated_at
  BEFORE UPDATE ON public.ai_conversations
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();

CREATE TABLE IF NOT EXISTS public.ai_request_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES public.owner_profile(owner_id) ON DELETE CASCADE,
  conversation_id UUID,
  preview_id UUID,
  model_name TEXT NOT NULL DEFAULT 'gemini-2.5-flash' CHECK (btrim(model_name) <> ''),
  prompt_sha256 TEXT NOT NULL CHECK (prompt_sha256 ~ '^[0-9a-f]{64}$'),
  context_sha256 TEXT NOT NULL CHECK (context_sha256 ~ '^[0-9a-f]{64}$'),
  selected_record_count INTEGER NOT NULL DEFAULT 0 CHECK (selected_record_count >= 0),
  status TEXT NOT NULL CHECK (
    status IN (
      'preview_created',
      'confirmed_sent',
      'rejected_ai_disabled',
      'rejected_expired',
      'rejected_integrity_mismatch',
      'provider_error'
    )
  ),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_ai_request_logs_owner_id UNIQUE (owner_id, id),
  CONSTRAINT fk_ai_request_logs_conversation
    FOREIGN KEY (owner_id, conversation_id)
    REFERENCES public.ai_conversations(owner_id, id)
    ON DELETE SET NULL (conversation_id),
  CONSTRAINT fk_ai_request_logs_preview
    FOREIGN KEY (owner_id, preview_id)
    REFERENCES public.ai_consent_previews(owner_id, id)
    ON DELETE SET NULL (preview_id)
);

CREATE INDEX IF NOT EXISTS idx_ai_request_logs_owner_created
  ON public.ai_request_logs (owner_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.ai_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES public.owner_profile(owner_id) ON DELETE CASCADE,
  conversation_id UUID NOT NULL,
  request_log_id UUID,
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
  content TEXT NOT NULL CHECK (btrim(content) <> ''),
  context_snapshot_meta JSONB NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(context_snapshot_meta) = 'object'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_ai_messages_owner_id UNIQUE (owner_id, id),
  CONSTRAINT fk_ai_messages_conversation
    FOREIGN KEY (owner_id, conversation_id)
    REFERENCES public.ai_conversations(owner_id, id)
    ON DELETE CASCADE,
  CONSTRAINT fk_ai_messages_request_log
    FOREIGN KEY (owner_id, request_log_id)
    REFERENCES public.ai_request_logs(owner_id, id)
    ON DELETE SET NULL (request_log_id)
);

CREATE INDEX IF NOT EXISTS idx_ai_messages_owner_conv_created
  ON public.ai_messages (owner_id, conversation_id, created_at ASC);

-- ============================================================================
-- 10. Secure Read-Only Combined Financial Ledger View (Zero Double-Counting)
-- ============================================================================
CREATE OR REPLACE VIEW public.financial_ledger_view
WITH (security_invoker = true) AS
SELECT
  ir.owner_id,
  ir.id AS record_id,
  ir.client_external_id,
  'transaction'::text AS origin_kind,
  'income'::text AS entry_type,
  ir.title,
  ir.amount_minor,
  ir.currency,
  ir.category,
  ir.received_date AS entry_date,
  ir.account,
  NULL::uuid AS source_id,
  ir.notes,
  ir.created_at
FROM public.income_records ir

UNION ALL

SELECT
  ex.owner_id,
  ex.id AS record_id,
  ex.client_external_id,
  'transaction'::text AS origin_kind,
  'expense'::text AS entry_type,
  ex.title,
  ex.amount_minor,
  ex.currency,
  ex.category,
  ex.spent_date AS entry_date,
  ex.account,
  NULL::uuid AS source_id,
  ex.notes,
  ex.created_at
FROM public.expenses ex

UNION ALL

SELECT
  ar.owner_id,
  ar.id AS record_id,
  ar.client_external_id,
  'allowance'::text AS origin_kind,
  'income'::text AS entry_type,
  ar.source_name_snapshot AS title,
  ar.received_amount_minor AS amount_minor,
  ar.currency,
  'Allowance'::text AS category,
  ar.received_date AS entry_date,
  'Allowance'::text AS account,
  ar.source_id,
  ar.notes,
  ar.created_at
FROM public.allowance_records ar
WHERE ar.status = 'received'
  AND ar.received_amount_minor IS NOT NULL
  AND ar.received_amount_minor > 0
  AND ar.received_date IS NOT NULL;

REVOKE ALL ON public.financial_ledger_view FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.financial_ledger_view TO authenticated;

-- ============================================================================
-- 11. Privilege Hardening & Strict Single-Owner Row-Level Security (RLS)
-- ============================================================================
REVOKE ALL ON TABLE public.owner_profile FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.owner_profile TO authenticated;

ALTER TABLE public.owner_profile ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.owner_profile FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS owner_profile_select_owner ON public.owner_profile;
CREATE POLICY owner_profile_select_owner ON public.owner_profile
  FOR SELECT TO authenticated
  USING (private.is_sole_owner() AND owner_id = auth.uid());

DROP POLICY IF EXISTS owner_profile_insert_owner ON public.owner_profile;
CREATE POLICY owner_profile_insert_owner ON public.owner_profile
  FOR INSERT TO authenticated
  WITH CHECK (private.is_sole_owner() AND owner_id = auth.uid());

DROP POLICY IF EXISTS owner_profile_update_owner ON public.owner_profile;
CREATE POLICY owner_profile_update_owner ON public.owner_profile
  FOR UPDATE TO authenticated
  USING (private.is_sole_owner() AND owner_id = auth.uid())
  WITH CHECK (private.is_sole_owner() AND owner_id = auth.uid());

-- AI Consent Previews: read-only for authenticated JWT clients (prevent direct client
-- forging, tampering, un-consumption, or deletion via PostgREST). Phase 3D Express
-- routes will mint and consume previews via a narrow server-side consent writer while
-- keeping all ordinary workspace CRUD strictly on the authenticated owner's JWT.
REVOKE ALL ON TABLE public.ai_consent_previews FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.ai_consent_previews TO authenticated;

ALTER TABLE public.ai_consent_previews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_consent_previews FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS ai_consent_previews_select_owner ON public.ai_consent_previews;
CREATE POLICY ai_consent_previews_select_owner ON public.ai_consent_previews
  FOR SELECT TO authenticated
  USING (private.is_sole_owner() AND owner_id = auth.uid());

-- Append-only AI request logs (SELECT and INSERT only; no UPDATE or DELETE)
REVOKE ALL ON TABLE public.ai_request_logs FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON TABLE public.ai_request_logs TO authenticated;

ALTER TABLE public.ai_request_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_request_logs FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS ai_request_logs_select_owner ON public.ai_request_logs;
CREATE POLICY ai_request_logs_select_owner ON public.ai_request_logs
  FOR SELECT TO authenticated
  USING (private.is_sole_owner() AND owner_id = auth.uid());

DROP POLICY IF EXISTS ai_request_logs_insert_owner ON public.ai_request_logs;
CREATE POLICY ai_request_logs_insert_owner ON public.ai_request_logs
  FOR INSERT TO authenticated
  WITH CHECK (private.is_sole_owner() AND owner_id = auth.uid());

-- Full owner-only CRUD tables
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'migration_batches',
    'academic_subjects',
    'assignments',
    'personal_projects',
    'tasks',
    'project_tasks',
    'calendar_events',
    'income_records',
    'expenses',
    'budgets',
    'allowance_sources',
    'allowance_records',
    'inbox_items',
    'habits',
    'habit_logs',
    'ai_conversations',
    'ai_messages'
  ]
  LOOP
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC, anon, authenticated;', tbl);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.%I TO authenticated;', tbl);
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', tbl);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY;', tbl);

    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I;', tbl || '_select_owner', tbl);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING (private.is_sole_owner() AND owner_id = auth.uid());',
      tbl || '_select_owner', tbl
    );

    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I;', tbl || '_insert_owner', tbl);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR INSERT TO authenticated WITH CHECK (private.is_sole_owner() AND owner_id = auth.uid());',
      tbl || '_insert_owner', tbl
    );

    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I;', tbl || '_update_owner', tbl);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR UPDATE TO authenticated USING (private.is_sole_owner() AND owner_id = auth.uid()) WITH CHECK (private.is_sole_owner() AND owner_id = auth.uid());',
      tbl || '_update_owner', tbl
    );

    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I;', tbl || '_delete_owner', tbl);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR DELETE TO authenticated USING (private.is_sole_owner() AND owner_id = auth.uid());',
      tbl || '_delete_owner', tbl
    );
  END LOOP;
END $$;

COMMIT;
