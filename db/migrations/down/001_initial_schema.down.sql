-- CENTRA Phase 3A Rollback Migration (001_initial_schema.down.sql)
-- Reverses all objects created in db/migrations/001_initial_schema.sql in strict dependency order.

BEGIN;

DROP VIEW IF EXISTS public.financial_ledger_view;

DROP TRIGGER IF EXISTS trg_ai_consent_previews_immutable ON public.ai_consent_previews;
DROP TRIGGER IF EXISTS trg_allowance_sources_cleanup_expected ON public.allowance_sources;

DROP TABLE IF EXISTS public.ai_messages;
DROP TABLE IF EXISTS public.ai_request_logs;
DROP TABLE IF EXISTS public.ai_conversations;
DROP TABLE IF EXISTS public.ai_consent_previews;

DROP TABLE IF EXISTS public.habit_logs;
DROP TABLE IF EXISTS public.habits;
DROP TABLE IF EXISTS public.inbox_items;

DROP TABLE IF EXISTS public.allowance_records;
DROP TABLE IF EXISTS public.allowance_sources;
DROP TABLE IF EXISTS public.budgets;
DROP TABLE IF EXISTS public.expenses;
DROP TABLE IF EXISTS public.income_records;

DROP TABLE IF EXISTS public.calendar_events;
DROP TABLE IF EXISTS public.project_tasks;
DROP TABLE IF EXISTS public.tasks;
DROP TABLE IF EXISTS public.personal_projects;

DROP TABLE IF EXISTS public.assignments;
DROP TABLE IF EXISTS public.academic_subjects;

DROP TABLE IF EXISTS public.migration_batches;
DROP TABLE IF EXISTS public.owner_profile;
DROP TABLE IF EXISTS private.owner_identity;

DROP FUNCTION IF EXISTS private.protect_ai_consent_preview_immutability();
DROP FUNCTION IF EXISTS private.cleanup_expected_allowance_on_source_delete();
DROP FUNCTION IF EXISTS private.is_sole_owner();
DROP FUNCTION IF EXISTS private.set_updated_at();

DROP SCHEMA IF EXISTS private;

COMMIT;
