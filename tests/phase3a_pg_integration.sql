-- CENTRA Phase 3A Live PostgreSQL 15+ Security & Integrity Verification Suite
-- Run ONLY after explicit database provisioning approval in Phase 3B+.
--
-- PREREQUISITES:
-- 1. Supabase PostgreSQL 15+ (provides `anon` and `authenticated` roles plus `auth.uid()`).
--    If running on a vanilla PostgreSQL 15+ test container WITHOUT Supabase, a test harness
--    must create the roles & auth shim BEFORE applying 001_initial_schema.sql, e.g.:
--      CREATE ROLE anon NOLOGIN;
--      CREATE ROLE authenticated NOLOGIN;
--      CREATE SCHEMA IF NOT EXISTS auth;
--      CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
--        SELECT NULLIF(current_setting('request.jwt.claim.sub', true), '')::uuid;
--      $$;
--
-- 2. Recommended live verification sequence (including rollback & reapplication test):
--      psql -v ON_ERROR_STOP=1 -f db/migrations/001_initial_schema.sql
--      psql -v ON_ERROR_STOP=1 -f tests/phase3a_pg_integration.sql
--      psql -v ON_ERROR_STOP=1 -f db/migrations/down/001_initial_schema.down.sql
--      psql -v ON_ERROR_STOP=1 -f db/migrations/001_initial_schema.sql
--      psql -v ON_ERROR_STOP=1 -f tests/phase3a_pg_integration.sql
--
-- All data mutations inside this script run in a single transaction and ROLLBACK at the end.

BEGIN;

DO $$
DECLARE
  v_owner_uid UUID := '11111111-1111-4111-8111-111111111111';
  v_intruder_uid UUID := '22222222-2222-4222-8222-222222222222';
  v_source_id UUID;
  v_subject_id UUID;
  v_project_id UUID;
  v_task_id UUID;
  v_inbox_id UUID;
  v_habit_id UUID;
  v_expected_id UUID;
  v_received_id UUID;
  v_skipped_id UUID;
  v_manual_expected_id UUID;
  v_conv_id UUID;
  v_preview_id UUID;
  v_expired_preview_id UUID;
  v_log_id UUID;
  v_count BIGINT;
  v_usd_net BIGINT;
  v_khr_net BIGINT;
BEGIN
  -- --------------------------------------------------------------------------
  -- 1. Sole owner allowlist & owner_profile defaults
  -- --------------------------------------------------------------------------
  INSERT INTO private.owner_identity (auth_uid, owner_email)
  VALUES (v_owner_uid, 'rohengmov2@gmail.com');

  INSERT INTO public.owner_profile (owner_id, email, display_name)
  VALUES (v_owner_uid, 'rohengmov2@gmail.com', 'CENTRA Owner');

  BEGIN
    INSERT INTO private.owner_identity (auth_uid, owner_email)
    VALUES (v_intruder_uid, 'intruder@example.com');
    RAISE EXCEPTION 'Expected singleton_slot check to reject second owner_identity row';
  EXCEPTION WHEN unique_violation OR check_violation THEN
    NULL;
  END;

  SELECT COUNT(*) INTO v_count
  FROM public.owner_profile
  WHERE owner_id = v_owner_uid AND ai_enabled = FALSE AND default_currency = 'USD';
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'owner_profile defaults failed verification';
  END IF;

  -- Seed server-issued AI consent previews (Phase 3D server boundary simulation)
  INSERT INTO public.ai_consent_previews (
    owner_id, prompt_sha256, selected_records, selected_record_count, context_sha256, expires_at
  )
  VALUES (
    v_owner_uid, repeat('a', 64), '[{"entityType":"task","id":"t1"}]'::jsonb, 1, repeat('b', 64), NOW() + INTERVAL '5 minutes'
  )
  RETURNING id INTO v_preview_id;

  INSERT INTO public.ai_consent_previews (
    owner_id, prompt_sha256, selected_records, selected_record_count, context_sha256, created_at, expires_at
  )
  VALUES (
    v_owner_uid, repeat('c', 64), '[]'::jsonb, 0, repeat('d', 64), NOW() - INTERVAL '10 minutes', NOW() - INTERVAL '5 minutes'
  )
  RETURNING id INTO v_expired_preview_id;

  -- --------------------------------------------------------------------------
  -- 2. anon access denial for protected data, ledger view, and private helpers
  -- --------------------------------------------------------------------------
  PERFORM set_config('role', 'anon', true);

  BEGIN
    EXECUTE 'SELECT COUNT(*) FROM public.owner_profile';
    RAISE EXCEPTION 'anon must not read public.owner_profile';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    EXECUTE 'SELECT COUNT(*) FROM public.income_records';
    RAISE EXCEPTION 'anon must not read public.income_records';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    EXECUTE 'SELECT COUNT(*) FROM public.expenses';
    RAISE EXCEPTION 'anon must not read public.expenses';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    EXECUTE 'SELECT COUNT(*) FROM public.allowance_records';
    RAISE EXCEPTION 'anon must not read public.allowance_records';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    EXECUTE 'SELECT COUNT(*) FROM public.financial_ledger_view';
    RAISE EXCEPTION 'anon must not read public.financial_ledger_view';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    EXECUTE 'SELECT COUNT(*) FROM public.ai_consent_previews';
    RAISE EXCEPTION 'anon must not read public.ai_consent_previews';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    EXECUTE 'SELECT private.is_sole_owner()';
    RAISE EXCEPTION 'anon must not execute private.is_sole_owner()';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  RESET role;

  -- --------------------------------------------------------------------------
  -- 3. Authenticated intruder isolation
  -- --------------------------------------------------------------------------
  PERFORM set_config('request.jwt.claim.sub', v_intruder_uid::text, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_intruder_uid, 'role', 'authenticated')::text, true);
  PERFORM set_config('role', 'authenticated', true);

  SELECT COUNT(*) INTO v_count FROM public.owner_profile;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'Intruder authenticated user saw owner_profile rows';
  END IF;

  SELECT COUNT(*) INTO v_count FROM public.ai_consent_previews;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'Intruder authenticated user saw ai_consent_previews rows';
  END IF;

  BEGIN
    INSERT INTO public.tasks (owner_id, title, due_date)
    VALUES (v_intruder_uid, 'Unauthorized row', CURRENT_DATE);
    RAISE EXCEPTION 'Intruder must be blocked from inserting into tasks';
  EXCEPTION WHEN insufficient_privilege OR check_violation THEN
    NULL;
  END;

  RESET role;

  -- --------------------------------------------------------------------------
  -- 4. Authenticated sole owner: profile protection, USD/KHR, budgets, allowances, ledger
  -- --------------------------------------------------------------------------
  PERFORM set_config('request.jwt.claim.sub', v_owner_uid::text, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_owner_uid, 'role', 'authenticated')::text, true);
  PERFORM set_config('role', 'authenticated', true);

  -- private.owner_identity unreadable by authenticated
  BEGIN
    EXECUTE 'SELECT COUNT(*) FROM private.owner_identity';
    RAISE EXCEPTION 'authenticated must not read private.owner_identity';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  -- owner_profile cannot be deleted by authenticated
  BEGIN
    DELETE FROM public.owner_profile WHERE owner_id = v_owner_uid;
    RAISE EXCEPTION 'authenticated must not delete owner_profile';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  -- USD & KHR income & expenses
  INSERT INTO public.income_records (owner_id, title, amount_minor, currency, received_date)
  VALUES
    (v_owner_uid, 'USD Stipend', 100000, 'USD', CURRENT_DATE),
    (v_owner_uid, 'KHR Freelance', 200000, 'KHR', CURRENT_DATE);

  INSERT INTO public.expenses (owner_id, title, amount_minor, currency, category, spent_date)
  VALUES
    (v_owner_uid, 'USD Rent', 40000, 'USD', 'Housing', CURRENT_DATE),
    (v_owner_uid, 'KHR Coffee', 12000, 'KHR', 'Food & Dining', CURRENT_DATE);

  BEGIN
    INSERT INTO public.expenses (owner_id, title, amount_minor, currency, category, spent_date)
    VALUES (v_owner_uid, 'Bad Currency', 1000, 'EUR', 'Other', CURRENT_DATE);
    RAISE EXCEPTION 'EUR should be rejected';
  EXCEPTION WHEN check_violation THEN NULL;
  END;

  BEGIN
    INSERT INTO public.income_records (owner_id, title, amount_minor, currency, received_date)
    VALUES (v_owner_uid, 'Zero Income', 0, 'USD', CURRENT_DATE);
    RAISE EXCEPTION 'Non-positive income amount_minor should be rejected';
  EXCEPTION WHEN check_violation THEN NULL;
  END;

  -- Budgets: same category allowed in USD & KHR, duplicate (owner, category, currency) rejected
  INSERT INTO public.budgets (owner_id, category, currency, monthly_limit_minor)
  VALUES
    (v_owner_uid, 'Food & Dining', 'USD', 45000),
    (v_owner_uid, 'Food & Dining', 'KHR', 400000);

  BEGIN
    INSERT INTO public.budgets (owner_id, category, currency, monthly_limit_minor)
    VALUES (v_owner_uid, 'Food & Dining', 'USD', 50000);
    RAISE EXCEPTION 'Duplicate (owner_id, category, currency) budget must fail';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;

  -- Stage 1 academic credits compatibility (> 30 accepted when >= 0)
  INSERT INTO public.academic_subjects (owner_id, code, title, credits)
  VALUES (v_owner_uid, 'CS-410', 'Distributed Systems', 32)
  RETURNING id INTO v_subject_id;

  -- Invalid allowance status/payload combinations rejected
  BEGIN
    INSERT INTO public.allowance_records (
      owner_id, source_id, source_name_snapshot, currency, period_key,
      scheduled_date, expected_amount_minor, status, is_manual
    )
    VALUES (
      v_owner_uid, NULL, 'Broken Scheduled', 'USD', '2026-12',
      CURRENT_DATE, 5000, 'expected', FALSE
    );
    RAISE EXCEPTION 'Scheduled expected allowance without source_id must fail';
  EXCEPTION WHEN check_violation THEN NULL;
  END;

  BEGIN
    INSERT INTO public.allowance_records (
      owner_id, source_id, source_name_snapshot, currency, period_key,
      scheduled_date, expected_amount_minor, received_amount_minor, received_date, status, is_manual
    )
    VALUES (
      v_owner_uid, NULL, 'Missing Received Fields', 'USD', 'manual:bad-1',
      CURRENT_DATE, 5000, NULL, NULL, 'received', TRUE
    );
    RAISE EXCEPTION 'Received allowance without received_amount_minor/received_date must fail';
  EXCEPTION WHEN check_violation THEN NULL;
  END;

  BEGIN
    INSERT INTO public.allowance_records (
      owner_id, source_id, source_name_snapshot, currency, period_key,
      scheduled_date, expected_amount_minor, received_amount_minor, received_date, status, is_manual
    )
    VALUES (
      v_owner_uid, NULL, 'Skipped With Amount', 'USD', 'manual:bad-2',
      CURRENT_DATE, 5000, 5000, CURRENT_DATE, 'skipped', TRUE
    );
    RAISE EXCEPTION 'Skipped allowance with received_amount_minor must fail';
  EXCEPTION WHEN check_violation THEN NULL;
  END;

  -- Manual expected & Stage 1 legacy period_key compatibility
  INSERT INTO public.allowance_records (
    owner_id, source_id, source_name_snapshot, currency, period_key,
    scheduled_date, expected_amount_minor, status, is_manual
  )
  VALUES (
    v_owner_uid, NULL, 'Manual Expected Bonus', 'USD', 'legacy-bonus-dec',
    CURRENT_DATE, 25000, 'expected', TRUE
  )
  RETURNING id INTO v_manual_expected_id;

  -- Duplicate manual period_key rejected
  BEGIN
    INSERT INTO public.allowance_records (
      owner_id, source_id, source_name_snapshot, currency, period_key,
      scheduled_date, expected_amount_minor, status, is_manual
    )
    VALUES (
      v_owner_uid, NULL, 'Duplicate Manual Key', 'USD', 'legacy-bonus-dec',
      CURRENT_DATE, 25000, 'expected', TRUE
    );
    RAISE EXCEPTION 'Duplicate manual period_key must fail';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;

  -- Allowance source: duplicate scheduled period, source deletion preserving history, and revert guard
  INSERT INTO public.allowance_sources (
    owner_id, name, amount_minor, currency, frequency, start_date
  )
  VALUES (v_owner_uid, 'Weekly KHR', 60000, 'KHR', 'weekly', CURRENT_DATE)
  RETURNING id INTO v_source_id;

  INSERT INTO public.allowance_records (
    owner_id, source_id, source_name_snapshot, currency, period_key,
    scheduled_date, expected_amount_minor, status, is_manual
  )
  VALUES (
    v_owner_uid, v_source_id, 'Weekly KHR', 'KHR', '2026-12-13',
    CURRENT_DATE + 7, 60000, 'expected', FALSE
  )
  RETURNING id INTO v_expected_id;

  BEGIN
    INSERT INTO public.allowance_records (
      owner_id, source_id, source_name_snapshot, currency, period_key,
      scheduled_date, expected_amount_minor, status, is_manual
    )
    VALUES (
      v_owner_uid, v_source_id, 'Weekly KHR', 'KHR', '2026-12-13',
      CURRENT_DATE + 7, 60000, 'expected', FALSE
    );
    RAISE EXCEPTION 'Duplicate scheduled (owner_id, source_id, period_key) must fail';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;

  INSERT INTO public.allowance_records (
    owner_id, source_id, source_name_snapshot, currency, period_key,
    scheduled_date, expected_amount_minor, received_amount_minor, received_date, status, is_manual
  )
  VALUES (
    v_owner_uid, v_source_id, 'Weekly KHR', 'KHR', '2026-12-06',
    CURRENT_DATE, 60000, 60000, CURRENT_DATE, 'received', FALSE
  )
  RETURNING id INTO v_received_id;

  INSERT INTO public.allowance_records (
    owner_id, source_id, source_name_snapshot, currency, period_key,
    scheduled_date, expected_amount_minor, status, is_manual
  )
  VALUES (
    v_owner_uid, v_source_id, 'Weekly KHR', 'KHR', '2026-11-29',
    CURRENT_DATE - 7, 60000, 'skipped', FALSE
  )
  RETURNING id INTO v_skipped_id;

  DELETE FROM public.allowance_sources WHERE id = v_source_id;

  SELECT COUNT(*) INTO v_count FROM public.allowance_records WHERE id = v_expected_id;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'Pending expected allowance row must be deleted when source is deleted';
  END IF;

  SELECT COUNT(*) INTO v_count
  FROM public.allowance_records
  WHERE id IN (v_received_id, v_skipped_id) AND source_id IS NULL;
  IF v_count <> 2 THEN
    RAISE EXCEPTION 'Historical received and skipped allowance rows must be preserved with source_id = NULL';
  END IF;

  -- Reverting a deleted-source historical record back to expected must fail
  BEGIN
    UPDATE public.allowance_records
    SET status = 'expected', received_amount_minor = NULL, received_date = NULL
    WHERE id = v_received_id;
    RAISE EXCEPTION 'Reverting deleted-source record back to expected must fail';
  EXCEPTION WHEN check_violation THEN NULL;
  END;

  -- Verify financial_ledger_view currency-separated totals & exclusion of expected/skipped
  -- USD: +100000 income - 40000 expense = 60000 (manual expected 25000 excluded)
  -- KHR: +200000 income + 60000 received allowance - 12000 expense = 248000 (skipped 60000 excluded)
  SELECT
    COALESCE(SUM(CASE WHEN entry_type = 'income' THEN amount_minor ELSE -amount_minor END) FILTER (WHERE currency = 'USD'), 0),
    COALESCE(SUM(CASE WHEN entry_type = 'income' THEN amount_minor ELSE -amount_minor END) FILTER (WHERE currency = 'KHR'), 0)
  INTO v_usd_net, v_khr_net
  FROM public.financial_ledger_view;

  IF v_usd_net <> 60000 OR v_khr_net <> 248000 THEN
    RAISE EXCEPTION 'financial_ledger_view mismatch: expected USD=60000 KHR=248000, got USD=% KHR=%', v_usd_net, v_khr_net;
  END IF;

  -- --------------------------------------------------------------------------
  -- 5. ON DELETE SET NULL (<col>) preserving owner_id & ON DELETE CASCADE checks
  -- --------------------------------------------------------------------------
  INSERT INTO public.personal_projects (owner_id, name, deadline)
  VALUES (v_owner_uid, 'Phase 3 Project', CURRENT_DATE + 10)
  RETURNING id INTO v_project_id;

  INSERT INTO public.tasks (owner_id, title, due_date)
  VALUES (v_owner_uid, 'Linked Task', CURRENT_DATE + 1)
  RETURNING id INTO v_task_id;

  INSERT INTO public.project_tasks (owner_id, project_id, task_id)
  VALUES (v_owner_uid, v_project_id, v_task_id);

  INSERT INTO public.inbox_items (owner_id, content, status, converted_task_id)
  VALUES (v_owner_uid, 'Convert me', 'organized', v_task_id)
  RETURNING id INTO v_inbox_id;

  -- Delete task -> project_tasks cascades, inbox_items preserves owner_id with converted_task_id = NULL
  DELETE FROM public.tasks WHERE id = v_task_id;

  SELECT COUNT(*) INTO v_count FROM public.project_tasks WHERE task_id = v_task_id;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'project_tasks must cascade on task deletion';
  END IF;

  SELECT COUNT(*) INTO v_count
  FROM public.inbox_items
  WHERE id = v_inbox_id AND owner_id = v_owner_uid AND converted_task_id IS NULL;
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'inbox_items must preserve owner_id and set converted_task_id = NULL';
  END IF;

  -- Habits -> habit_logs CASCADE
  INSERT INTO public.habits (owner_id, name)
  VALUES (v_owner_uid, 'Daily Review')
  RETURNING id INTO v_habit_id;

  INSERT INTO public.habit_logs (owner_id, habit_id, completed_date)
  VALUES (v_owner_uid, v_habit_id, CURRENT_DATE);

  DELETE FROM public.habits WHERE id = v_habit_id;
  SELECT COUNT(*) INTO v_count FROM public.habit_logs WHERE habit_id = v_habit_id;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'habit_logs must cascade on habit deletion';
  END IF;

  -- Academic subjects -> assignments CASCADE
  INSERT INTO public.assignments (owner_id, subject_id, title, due_date)
  VALUES (v_owner_uid, v_subject_id, 'Lab 1', CURRENT_DATE);
  DELETE FROM public.academic_subjects WHERE id = v_subject_id;
  SELECT COUNT(*) INTO v_count FROM public.assignments WHERE subject_id = v_subject_id;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'assignments must cascade on subject deletion';
  END IF;

  -- --------------------------------------------------------------------------
  -- 6. AI Consent Previews & Append-Only Logs / Conversations / Messages
  -- --------------------------------------------------------------------------
  -- authenticated can SELECT own preview, CANNOT INSERT/UPDATE/DELETE
  SELECT COUNT(*) INTO v_count FROM public.ai_consent_previews WHERE id = v_preview_id;
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'Owner must be able to SELECT own ai_consent_previews row';
  END IF;

  BEGIN
    INSERT INTO public.ai_consent_previews (
      owner_id, prompt_sha256, selected_records, selected_record_count, context_sha256, expires_at
    )
    VALUES (
      v_owner_uid, repeat('e', 64), '[]'::jsonb, 0, repeat('f', 64), NOW() + INTERVAL '5 minutes'
    );
    RAISE EXCEPTION 'authenticated must not directly INSERT ai_consent_previews';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    UPDATE public.ai_consent_previews SET consumed_at = NOW() WHERE id = v_preview_id;
    RAISE EXCEPTION 'authenticated must not directly UPDATE ai_consent_previews';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    DELETE FROM public.ai_consent_previews WHERE id = v_preview_id;
    RAISE EXCEPTION 'authenticated must not directly DELETE ai_consent_previews';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  -- AI conversations, append-only request logs, and messages
  INSERT INTO public.ai_conversations (owner_id, title)
  VALUES (v_owner_uid, 'Test Briefing')
  RETURNING id INTO v_conv_id;

  INSERT INTO public.ai_request_logs (
    owner_id, conversation_id, preview_id, prompt_sha256, context_sha256, selected_record_count, status
  )
  VALUES (
    v_owner_uid, v_conv_id, v_preview_id, repeat('a', 64), repeat('b', 64), 1, 'confirmed_sent'
  )
  RETURNING id INTO v_log_id;

  INSERT INTO public.ai_messages (owner_id, conversation_id, request_log_id, role, content)
  VALUES (v_owner_uid, v_conv_id, v_log_id, 'assistant', 'Briefing response');

  BEGIN
    UPDATE public.ai_request_logs SET status = 'provider_error' WHERE id = v_log_id;
    RAISE EXCEPTION 'ai_request_logs must be append-only (no UPDATE)';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    DELETE FROM public.ai_request_logs WHERE id = v_log_id;
    RAISE EXCEPTION 'ai_request_logs must be append-only (no DELETE)';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  -- Deleting ai_conversations cascades ai_messages and sets ai_request_logs.conversation_id = NULL preserving owner_id
  DELETE FROM public.ai_conversations WHERE id = v_conv_id;

  SELECT COUNT(*) INTO v_count FROM public.ai_messages WHERE conversation_id = v_conv_id;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'ai_messages must cascade on ai_conversations deletion';
  END IF;

  SELECT COUNT(*) INTO v_count
  FROM public.ai_request_logs
  WHERE id = v_log_id AND owner_id = v_owner_uid AND conversation_id IS NULL;
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'ai_request_logs must preserve owner_id with conversation_id = NULL';
  END IF;

  RESET role;

  -- --------------------------------------------------------------------------
  -- 7. Server-side trigger checks on ai_consent_previews & cross-owner composite FK check
  -- --------------------------------------------------------------------------
  -- Binding metadata immutability
  BEGIN
    UPDATE public.ai_consent_previews
    SET prompt_sha256 = repeat('z', 64)
    WHERE id = v_preview_id;
    RAISE EXCEPTION 'Mutating ai_consent_previews.prompt_sha256 must fail';
  EXCEPTION WHEN raise_exception OR check_violation THEN NULL;
  END;

  -- Expired preview cannot be consumed
  BEGIN
    UPDATE public.ai_consent_previews
    SET consumed_at = NOW()
    WHERE id = v_expired_preview_id;
    RAISE EXCEPTION 'Consuming expired ai_consent_previews must fail';
  EXCEPTION WHEN raise_exception THEN NULL;
  END;

  -- Valid single-use consumption succeeds once, then cannot be reset or modified
  UPDATE public.ai_consent_previews
  SET consumed_at = NOW()
  WHERE id = v_preview_id;

  BEGIN
    UPDATE public.ai_consent_previews
    SET consumed_at = NULL
    WHERE id = v_preview_id;
    RAISE EXCEPTION 'Resetting ai_consent_previews.consumed_at must fail';
  EXCEPTION WHEN raise_exception THEN NULL;
  END;

  -- Cross-owner composite FK rejection (even when bypassing RLS as migration owner)
  INSERT INTO public.academic_subjects (owner_id, code, title)
  VALUES (v_owner_uid, 'ECON-215', 'Behavioral Econ')
  RETURNING id INTO v_subject_id;

  BEGIN
    INSERT INTO public.assignments (owner_id, subject_id, title, due_date)
    VALUES (v_intruder_uid, v_subject_id, 'Cross-Owner Injection', CURRENT_DATE);
    RAISE EXCEPTION 'Cross-owner composite FK insertion must fail';
  EXCEPTION WHEN foreign_key_violation THEN NULL;
  END;

  BEGIN
    INSERT INTO public.project_tasks (owner_id, project_id, task_id)
    VALUES (v_intruder_uid, v_project_id, gen_random_uuid());
    RAISE EXCEPTION 'Cross-owner composite FK on project_tasks must fail';
  EXCEPTION WHEN foreign_key_violation THEN NULL;
  END;
END $$;

ROLLBACK;
