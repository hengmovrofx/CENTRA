# CENTRA — Phase 3 Backend & Data Architecture

## 1. Architecture Assessment

CENTRA currently runs as a client-side React 19 + TypeScript + Vite SPA backed by browser `localStorage` (`centra_state_v1`, with read fallback to `lifeos_phase1_state_v1`). State mutations flow through `LifeOSContext` and persist via the `LifeOSRepository` interface in `src/services/storage.ts`.

### Strengths & Preservation Boundaries
- **Single repository boundary**: All persistence calls already go through `lifeOSRepository`, allowing an incremental adapter swap (`LocalStorageRepository` -> `ApiSyncRepository`) without rewriting UI modules.
- **No breaking rewrite**: `localStorage` stays active as the primary offline/local workspace until a hosted database is explicitly provisioned, tested, and verified with a rollback snapshot.
- **Migration risks identified**:
  1. **Client-generated string IDs** (`task-1`, `proj-1`, `tx-...`): Existing IDs are not UUIDs and may collide across devices unless mapped via `(user_id, client_external_id)` unique keys.
  2. **Legacy key split**: Older Phase 1 data may reside under `lifeos_phase1_state_v1`, while Phase 1.5+ writes to `centra_state_v1`. Export/migration readers must normalize both.
  3. **Financial ledger split**: Current UI stores both income and expenses in a single `transactions` array (`type: 'income' | 'expense'`), whereas the relational model separates `income_records` and `expenses` for clean reporting and constraints.
  4. **Project & Academic task coupling**: Tasks optionally link to `personal_projects` via `projectId` and to `academic_subjects` via `category === 'Academic'`. Migration must insert parent records (`personal_projects`, `academic_subjects`) before child task rows.
  5. **Browser secrets risk**: Moving to multi-device sync, Telegram, and Gemini AI must keep `GEMINI_API_KEY`, database credentials, and Telegram bot tokens strictly on the server.

---

## 2. Backend Technology Evaluation & Trade-Offs

| Option | Strengths | Trade-offs & Cost Notes | Recommendation |
| :--- | :--- | :--- | :--- |
| **Express + PostgreSQL (AI Studio Cloud SQL Developer Edition + Firebase Auth)** | Native TypeScript server (`server.ts`) co-hosted with Vite; full SQL control & Drizzle/pg compatibility; Google Sign-In via Firebase Auth; scale-to-zero free tier in AI Studio. | Requires Cloud SQL instance consent & provisioning; separate Telegram webhook endpoint must be registered on Express server. | **Primary Recommended Path** when ready to provision hosted Postgres inside AI Studio. |
| **Supabase (Managed Postgres + Auth + RLS)** | Built-in Auth, PostgREST, and Row-Level Security out of the box; generous free tier (500 MB DB, 50k MAU). | External vendor dependency; free projects pause after 7 days of inactivity; Pro tier starts at $25/mo. | Strong alternative if hosted outside AI Studio. |
| **Express + Self-Hosted Postgres** | Complete infrastructure control, zero vendor lock-in. | Requires managing backups, TLS, connection pooling, and auth flows manually. | Best only if deploying to custom VPS/cloud VMs. |

**Decision & Cost Guardrail**: No paid external services are provisioned automatically. Phase 3 establishes the **Express API foundation (`server.ts`)**, **PostgreSQL schema + RLS migrations (`db/migrations/001_initial_schema.sql`)**, and **backup verification/rollback contracts (`src/shared/contracts.ts`)** using existing free local dependencies. Provisioning Cloud SQL (free Developer tier) or Supabase requires explicit user confirmation.

---

## 3. Unified Relational Data Model (PostgreSQL)

Every private table carries `user_id UUID NOT NULL REFERENCES user_profiles(id) ON DELETE CASCADE`, `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`, `updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`, and an optional `client_external_id TEXT` with `UNIQUE (user_id, client_external_id)` for duplicate-free imports.

1. **`user_profiles`**: `id (UUID PK)`, `auth_uid (TEXT UNIQUE)`, `email`, `display_name`, `role_label`, `theme`, `currency`, `monthly_budget_target`, `week_starts_on_monday`.
2. **`academic_subjects`**: `id`, `user_id`, `code`, `title`, `instructor`, `credits`, `current_grade`, `schedule_text`.
3. **`assignments`**: `id`, `user_id`, `subject_id (FK -> academic_subjects)`, `title`, `due_date`, `status`, `notes`.
4. **`tasks`**: `id`, `user_id`, `title`, `notes`, `completed`, `priority`, `due_date`, `category`.
5. **`personal_projects`**: `id`, `user_id`, `name`, `description`, `status`, `progress`, `deadline`, `area`.
6. **`project_tasks`**: `id`, `user_id`, `project_id (FK -> personal_projects)`, `task_id (FK -> tasks)` — normalized join table with `UNIQUE (project_id, task_id)` supporting cross-project organization and clean cascade behavior.
7. **`calendar_events`**: `id`, `user_id`, `title`, `event_date`, `start_time`, `end_time`, `location`, `category`.
8. **`income_records`**: `id`, `user_id`, `title`, `amount_cents (BIGINT)`, `received_date`, `account`, `notes`.
9. **`expenses`**: `id`, `user_id`, `title`, `amount_cents (BIGINT)`, `category`, `spent_date`, `account`, `notes`.
10. **`budgets`**: `id`, `user_id`, `category`, `monthly_limit_cents (BIGINT)` with `UNIQUE (user_id, category)`.
11. **`inbox_items`**: `id`, `user_id`, `content`, `kind`, `status`, `tag`, `converted_task_id (FK -> tasks)`.
12. **`habits`**: `id`, `user_id`, `name`, `frequency_label`, `target_days_per_week`, `archived`.
13. **`habit_logs`**: `id`, `user_id`, `habit_id (FK -> habits)`, `completed_date` with `UNIQUE (habit_id, completed_date)`.
14. **`ai_conversations` & `ai_messages`**: `id`, `user_id`, `title`, `model`, `role ('user' | 'assistant')`, `content`, `context_snapshot_meta`.
15. **`telegram_links`**: `id`, `user_id`, `telegram_user_id (BIGINT UNIQUE)`, `telegram_username`, `link_code_hash`, `link_expires_at`, `verified_at`.
16. **`migration_batches`**: `id`, `user_id`, `source_version`, `payload_checksum`, `record_counts (JSONB)`, `status ('verified' | 'committed' | 'rolled_back')`.

---

## 4. Safe `localStorage` -> Database Migration Strategy

1. **Identify existing structures**: Read `centra_state_v1` (falling back to `lifeos_phase1_state_v1`) without mutating existing browser keys.
2. **Document & validate schemas**: Validate every exported/migrated JSON payload against `validateCentraExportPayload()` in `src/shared/contracts.ts`.
3. **Create SQL migrations**: Apply `db/migrations/001_initial_schema.sql` sequentially via a tracked migration runner.
4. **Safe Export & Import**: Users can export JSON backups anytime and dry-run/verify imports via `POST /api/migration/verify` or locally in Settings before committing.
5. **Prevent duplicate records**: Every imported entity preserves its `client_external_id` (`task-1`, `proj-1`, etc.) plus a deterministic content fingerprint; PostgreSQL `ON CONFLICT (user_id, client_external_id) DO NOTHING` prevents duplicate rows on retries.
6. **Verify imported data**: Compare pre-import entity counts and SHA-256 checksums against `migration_batches.record_counts`.
7. **Rollback strategy**:
   - Browser side: `createRollbackSnapshot()` stores `centra_rollback_snapshot_v1` in `localStorage` prior to any import, allowing instant 1-click restoration in Settings.
   - Server side: Database imports execute inside a single PostgreSQL transaction (`BEGIN ... COMMIT`) tagged with `migration_batch_id` so failed or user-reverted batches can be deleted cleanly without touching prior records.

---

## 5. Security Principles

- **Server-only secrets**: `GEMINI_API_KEY`, `DATABASE_URL`/`SQL_*`, `TELEGRAM_BOT_TOKEN`, and `TELEGRAM_WEBHOOK_SECRET` stay strictly in `process.env` on the Express server.
- **No secrets in `localStorage`**: Auth tokens live only in memory or `HttpOnly; Secure; SameSite=None; Partitioned` server cookies.
- **Strict input validation**: All API routes validate request bodies, sizes, types, and field ranges before processing.
- **Authenticated ownership**: Protected routes require verified `Authorization: Bearer` tokens; every query filters by authenticated `user_id`, backed by PostgreSQL Row-Level Security (`RLS`).

---

## 6. Future Telegram & AI Assistant Readiness

- **Telegram Bot**:
  - User generates a short-lived 6-character pairing code inside authenticated CENTRA Settings (`POST /api/integrations/telegram/link-code`, stored hashed with 10-minute expiry).
  - User sends `/link <CODE>` to the bot; Express webhook (`POST /api/webhooks/telegram`) verifies `X-Telegram-Bot-Api-Secret-Token` via timing-safe comparison, binds `telegram_user_id` to `user_id` in `telegram_links`, and routes subsequent `/task`, `/spend`, `/inbox` commands through the same validated domain layer.
- **AI Assistant (Server-Side Gemini API)**:
  - Future `POST /api/assistant/query` runs exclusively on the Express server using `@google/genai` with `process.env.GEMINI_API_KEY`, assembling only the authenticated user's permitted summary context and persisting turns to `ai_conversations` / `ai_messages`.
