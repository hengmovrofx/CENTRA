import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

const UP_MIGRATION_PATH = path.join(ROOT_DIR, 'db/migrations/001_initial_schema.sql');
const DOWN_MIGRATION_PATH = path.join(ROOT_DIR, 'db/migrations/down/001_initial_schema.down.sql');

const upSql = fs.readFileSync(UP_MIGRATION_PATH, 'utf8');
const downSql = fs.readFileSync(DOWN_MIGRATION_PATH, 'utf8');

interface ParsedTable {
  schema: string;
  name: string;
  fullName: string;
  body: string;
  orderIndex: number;
}

function stripSqlComments(sql: string): string {
  return sql
    .replace(/--.*$/gm, '')
    .replace(/\/\*[\s\S]*?\*\//g, '');
}

function parseCreateTables(sql: string): ParsedTable[] {
  const clean = stripSqlComments(sql);
  const tables: ParsedTable[] = [];
  const createRegex = /CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?([a-z_][a-z0-9_]*)\.([a-z_][a-z0-9_]*)\s*\(/gi;

  let match: RegExpExecArray | null;
  while ((match = createRegex.exec(clean)) !== null) {
    const schema = match[1].toLowerCase();
    const name = match[2].toLowerCase();
    const startIdx = match.index + match[0].length;

    let depth = 1;
    let i = startIdx;
    while (i < clean.length && depth > 0) {
      const ch = clean[i];
      if (ch === '(') depth++;
      else if (ch === ')') depth--;
      i++;
    }

    assert.equal(depth, 0, `Unbalanced parentheses in CREATE TABLE ${schema}.${name}`);
    const body = clean.slice(startIdx, i - 1);
    tables.push({
      schema,
      name,
      fullName: `${schema}.${name}`,
      body,
      orderIndex: tables.length,
    });
  }

  return tables;
}

function splitTopLevelItems(body: string): string[] {
  const items: string[] = [];
  let current = '';
  let depth = 0;
  let inSingleQuote = false;

  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    if (ch === "'") {
      if (inSingleQuote && body[i + 1] === "'") {
        current += "''";
        i++;
        continue;
      }
      inSingleQuote = !inSingleQuote;
      current += ch;
      continue;
    }

    if (!inSingleQuote) {
      if (ch === '(') depth++;
      else if (ch === ')') depth--;
      else if (ch === ',' && depth === 0) {
        items.push(current.trim());
        current = '';
        continue;
      }
    }
    current += ch;
  }

  if (current.trim().length > 0) {
    items.push(current.trim());
  }
  return items;
}

function extractUniqueKeySets(table: ParsedTable): string[] {
  const keys: string[] = [];
  const items = splitTopLevelItems(table.body);

  for (const item of items) {
    const inlineMatch = item.match(/^([a-z_][a-z0-9_]*)\s+[^,]*?\b(PRIMARY\s+KEY|UNIQUE)\b/i);
    if (inlineMatch) {
      keys.push(inlineMatch[1].toLowerCase());
    }

    const tableKeyMatch = item.match(
      /^(?:CONSTRAINT\s+[a-z_][a-z0-9_]*\s+)?(?:PRIMARY\s+KEY|UNIQUE)\s*\(([^)]+)\)/i
    );
    if (tableKeyMatch) {
      const cols = tableKeyMatch[1]
        .split(',')
        .map((c) => c.trim().toLowerCase())
        .join(',');
      keys.push(cols);
    }
  }

  return keys;
}

test('Migration files exist, wrap DDL in transactions, enforce PostgreSQL 15+, and guard all triggers', () => {
  assert.ok(upSql.length > 0, '001_initial_schema.sql must not be empty');
  assert.ok(downSql.length > 0, '001_initial_schema.down.sql must not be empty');

  const cleanUp = stripSqlComments(upSql).trim();
  const cleanDown = stripSqlComments(downSql).trim();

  assert.match(cleanUp, /^BEGIN;/i);
  assert.match(cleanUp, /COMMIT;$/i);
  assert.match(cleanDown, /^BEGIN;/i);
  assert.match(cleanDown, /COMMIT;$/i);

  assert.match(upSql, /server_version_num.*<\s*150000/i);
  assert.match(upSql, /CREATE\s+EXTENSION\s+IF\s+NOT\s+EXISTS\s+pgcrypto;/i);

  // Every CREATE TRIGGER must have a matching DROP TRIGGER IF EXISTS immediately before it
  const triggerMatches = Array.from(
    cleanUp.matchAll(/CREATE\s+TRIGGER\s+([a-z0-9_]+)\s+[\s\S]*?\s+ON\s+([a-z0-9_]+\.[a-z0-9_]+)/gi)
  );
  assert.equal(triggerMatches.length, 18, 'Expected 18 triggers with DROP TRIGGER IF EXISTS guards');

  for (const match of triggerMatches) {
    const trigName = match[1];
    const tableName = match[2];
    const dropRegex = new RegExp(
      `DROP\\s+TRIGGER\\s+IF\\s+EXISTS\\s+${trigName}\\s+ON\\s+${tableName.replace('.', '\\.')}\\s*;\\s*CREATE\\s+TRIGGER\\s+${trigName}`,
      'i'
    );
    assert.match(
      cleanUp,
      dropRegex,
      `Trigger ${trigName} on ${tableName} must be preceded by DROP TRIGGER IF EXISTS`
    );
  }
});

test('Migration table creation order and composite foreign keys reference existing parent keys', () => {
  const tables = parseCreateTables(upSql);
  const expectedPublicTables = [
    'owner_profile',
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
    'ai_consent_previews',
    'ai_conversations',
    'ai_request_logs',
    'ai_messages',
  ];

  assert.equal(
    tables.filter((t) => t.schema === 'private').map((t) => t.name).join(','),
    'owner_identity'
  );
  assert.deepEqual(
    tables.filter((t) => t.schema === 'public').map((t) => t.name),
    expectedPublicTables
  );

  const tableMap = new Map<string, { table: ParsedTable; uniqueKeys: string[] }>();
  for (const table of tables) {
    tableMap.set(table.fullName, {
      table,
      uniqueKeys: extractUniqueKeySets(table),
    });
  }

  for (const table of tables) {
    const items = splitTopLevelItems(table.body);

    for (const item of items) {
      const tableFkMatch = item.match(
        /FOREIGN\s+KEY\s*\(([^)]+)\)\s+REFERENCES\s+([a-z_][a-z0-9_]*\.[a-z_][a-z0-9_]*)\s*\(([^)]+)\)([\s\S]*)/i
      );
      if (tableFkMatch) {
        const localCols = tableFkMatch[1].split(',').map((c) => c.trim().toLowerCase());
        const targetName = tableFkMatch[2].toLowerCase();
        const targetCols = tableFkMatch[3]
          .split(',')
          .map((c) => c.trim().toLowerCase())
          .join(',');
        const trailing = tableFkMatch[4] || '';

        const targetEntry = tableMap.get(targetName);
        assert.ok(targetEntry, `FK in ${table.fullName} references unknown table ${targetName}`);
        assert.ok(
          targetEntry.table.orderIndex < table.orderIndex,
          `FK in ${table.fullName} references ${targetName} before it is created`
        );
        assert.ok(
          targetEntry.uniqueKeys.includes(targetCols),
          `FK in ${table.fullName} references (${targetCols}) on ${targetName}, which lacks matching PK/UNIQUE (has: ${targetEntry.uniqueKeys.join('; ')})`
        );

        if (/ON\s+DELETE\s+SET\s+NULL/i.test(trailing) && localCols.includes('owner_id')) {
          assert.match(
            trailing,
            /ON\s+DELETE\s+SET\s+NULL\s*\(\s*[a-z_][a-z0-9_]*\s*\)/i,
            `Composite FK on ${table.fullName} must use column-specific ON DELETE SET NULL (<col>) so owner_id is not nullified`
          );
          assert.doesNotMatch(
            trailing,
            /ON\s+DELETE\s+SET\s+NULL\s*\(\s*owner_id\s*\)/i,
            `Composite FK on ${table.fullName} must never nullify owner_id`
          );
        }
        continue;
      }

      const inlineFkMatch = item.match(
        /\bREFERENCES\s+([a-z_][a-z0-9_]*\.[a-z_][a-z0-9_]*)\s*\(([^)]+)\)/i
      );
      if (inlineFkMatch) {
        const targetName = inlineFkMatch[1].toLowerCase();
        const targetCols = inlineFkMatch[2]
          .split(',')
          .map((c) => c.trim().toLowerCase())
          .join(',');
        const targetEntry = tableMap.get(targetName);
        assert.ok(targetEntry, `Inline FK in ${table.fullName} references unknown table ${targetName}`);
        assert.ok(
          targetEntry.table.orderIndex < table.orderIndex,
          `Inline FK in ${table.fullName} references ${targetName} before creation`
        );
        assert.ok(
          targetEntry.uniqueKeys.includes(targetCols),
          `Inline FK in ${table.fullName} references (${targetCols}) on ${targetName} without matching PK/UNIQUE`
        );
      }
    }
  }

  const aiLogsEntry = tableMap.get('public.ai_request_logs');
  assert.ok(aiLogsEntry);
  assert.ok(aiLogsEntry.uniqueKeys.includes('owner_id,id'));
});

test('Strict single-owner RLS, non-circular private allowlist, and privilege hardening', () => {
  const tables = parseCreateTables(upSql);
  const cleanUp = stripSqlComments(upSql);

  assert.doesNotMatch(cleanUp, /app\.current_user_id/i);
  assert.doesNotMatch(cleanUp, /USING\s*\(\s*true\s*\)/i);
  assert.doesNotMatch(cleanUp, /WITH\s+CHECK\s*\(\s*true\s*\)/i);

  // Private allowlist: ENABLE RLS + REVOKE ALL, and explicitly NO FORCE ROW LEVEL SECURITY
  assert.match(cleanUp, /singleton_slot\s+SMALLINT\s+PRIMARY\s+KEY\s+DEFAULT\s+1\s+CHECK\s*\(\s*singleton_slot\s*=\s*1\s*\)/i);
  assert.match(cleanUp, /REVOKE\s+ALL\s+ON\s+TABLE\s+private\.owner_identity\s+FROM\s+PUBLIC,\s*anon,\s*authenticated/i);
  assert.match(cleanUp, /ALTER\s+TABLE\s+private\.owner_identity\s+ENABLE\s+ROW\s+LEVEL\s+SECURITY/i);
  assert.doesNotMatch(cleanUp, /ALTER\s+TABLE\s+private\.owner_identity\s+FORCE\s+ROW\s+LEVEL\s+SECURITY/i);
  assert.doesNotMatch(cleanUp, /CREATE\s+POLICY\s+[^\s]+\s+ON\s+private\.owner_identity/i);

  // is_sole_owner hardening; trigger functions must not grant EXECUTE to authenticated
  assert.match(
    cleanUp,
    /CREATE\s+OR\s+REPLACE\s+FUNCTION\s+private\.is_sole_owner\(\)[\s\S]*?STABLE[\s\S]*?SECURITY\s+DEFINER[\s\S]*?SET\s+search_path\s*=\s*''/i
  );
  assert.match(
    cleanUp,
    /REVOKE\s+ALL\s+ON\s+FUNCTION\s+private\.is_sole_owner\(\)\s+FROM\s+PUBLIC,\s*anon,\s*authenticated/i
  );
  assert.match(cleanUp, /GRANT\s+EXECUTE\s+ON\s+FUNCTION\s+private\.is_sole_owner\(\)\s+TO\s+authenticated/i);

  assert.doesNotMatch(cleanUp, /GRANT\s+EXECUTE\s+ON\s+FUNCTION\s+private\.set_updated_at\(\)\s+TO\s+authenticated/i);
  assert.doesNotMatch(cleanUp, /GRANT\s+EXECUTE\s+ON\s+FUNCTION\s+private\.cleanup_expected_allowance_on_source_delete\(\)\s+TO\s+authenticated/i);
  assert.doesNotMatch(cleanUp, /GRANT\s+EXECUTE\s+ON\s+FUNCTION\s+private\.protect_ai_consent_preview_immutability\(\)\s+TO\s+authenticated/i);

  // Every public table must be covered by explicit RLS hardening
  const loopMatch = cleanUp.match(/FOREACH\s+tbl\s+IN\s+ARRAY\s+ARRAY\[([\s\S]*?)\]/i);
  assert.ok(loopMatch, 'Expected RLS hardening loop for workspace tables');
  const loopTables = Array.from(loopMatch[1].matchAll(/'([a-z0-9_]+)'/gi)).map((m) => m[1]);

  const publicTableNames = tables.filter((t) => t.schema === 'public').map((t) => t.name);
  const coveredTables = new Set(['owner_profile', 'ai_consent_previews', 'ai_request_logs', ...loopTables]);
  for (const tbl of publicTableNames) {
    assert.ok(coveredTables.has(tbl), `Table public.${tbl} is missing from RLS hardening coverage`);
  }

  // Explicit verification for public.owner_profile RLS, FORCE RLS, and policies
  const ownerProfile = tables.find((t) => t.fullName === 'public.owner_profile')!;
  assert.match(ownerProfile.body, /ai_enabled\s+BOOLEAN\s+NOT\s+NULL\s+DEFAULT\s+FALSE/i);
  assert.match(ownerProfile.body, /default_currency\s+TEXT\s+NOT\s+NULL\s+DEFAULT\s+'USD'\s+CHECK\s*\(\s*default_currency\s+IN\s*\(\s*'USD',\s*'KHR'\s*\)\s*\)/i);
  assert.match(cleanUp, /REVOKE\s+ALL\s+ON\s+TABLE\s+public\.owner_profile\s+FROM\s+PUBLIC,\s*anon,\s*authenticated/i);
  assert.match(cleanUp, /GRANT\s+SELECT,\s*INSERT,\s*UPDATE\s+ON\s+TABLE\s+public\.owner_profile\s+TO\s+authenticated/i);
  assert.doesNotMatch(cleanUp, /GRANT[^\n;]*DELETE[^\n;]*ON\s+TABLE\s+public\.owner_profile/i);
  assert.match(cleanUp, /ALTER\s+TABLE\s+public\.owner_profile\s+ENABLE\s+ROW\s+LEVEL\s+SECURITY/i);
  assert.match(cleanUp, /ALTER\s+TABLE\s+public\.owner_profile\s+FORCE\s+ROW\s+LEVEL\s+SECURITY/i);
  assert.match(cleanUp, /CREATE\s+POLICY\s+owner_profile_select_owner\s+ON\s+public\.owner_profile\s+FOR\s+SELECT\s+TO\s+authenticated\s+USING\s*\(\s*private\.is_sole_owner\(\)\s+AND\s+owner_id\s*=\s*auth\.uid\(\)\s*\)/i);
  assert.match(cleanUp, /CREATE\s+POLICY\s+owner_profile_insert_owner\s+ON\s+public\.owner_profile\s+FOR\s+INSERT\s+TO\s+authenticated\s+WITH\s+CHECK\s*\(\s*private\.is_sole_owner\(\)\s+AND\s+owner_id\s*=\s*auth\.uid\(\)\s*\)/i);
  assert.match(cleanUp, /CREATE\s+POLICY\s+owner_profile_update_owner\s+ON\s+public\.owner_profile\s+FOR\s+UPDATE\s+TO\s+authenticated\s+USING\s*\(\s*private\.is_sole_owner\(\)\s+AND\s+owner_id\s*=\s*auth\.uid\(\)\s*\)\s*WITH\s+CHECK\s*\(\s*private\.is_sole_owner\(\)\s+AND\s+owner_id\s*=\s*auth\.uid\(\)\s*\)/i);
  assert.doesNotMatch(cleanUp, /CREATE\s+POLICY[^\n;]*ON\s+public\.owner_profile\s+FOR\s+DELETE/i);

  // Explicit verification for public.ai_request_logs RLS, FORCE RLS, and append-only policies
  assert.match(cleanUp, /REVOKE\s+ALL\s+ON\s+TABLE\s+public\.ai_request_logs\s+FROM\s+PUBLIC,\s*anon,\s*authenticated/i);
  assert.match(cleanUp, /GRANT\s+SELECT,\s*INSERT\s+ON\s+TABLE\s+public\.ai_request_logs\s+TO\s+authenticated/i);
  assert.doesNotMatch(cleanUp, /GRANT[^\n;]*(UPDATE|DELETE)[^\n;]*ON\s+TABLE\s+public\.ai_request_logs/i);
  assert.match(cleanUp, /ALTER\s+TABLE\s+public\.ai_request_logs\s+ENABLE\s+ROW\s+LEVEL\s+SECURITY/i);
  assert.match(cleanUp, /ALTER\s+TABLE\s+public\.ai_request_logs\s+FORCE\s+ROW\s+LEVEL\s+SECURITY/i);
  assert.match(cleanUp, /CREATE\s+POLICY\s+ai_request_logs_select_owner\s+ON\s+public\.ai_request_logs\s+FOR\s+SELECT\s+TO\s+authenticated\s+USING\s*\(\s*private\.is_sole_owner\(\)\s+AND\s+owner_id\s*=\s*auth\.uid\(\)\s*\)/i);
  assert.match(cleanUp, /CREATE\s+POLICY\s+ai_request_logs_insert_owner\s+ON\s+public\.ai_request_logs\s+FOR\s+INSERT\s+TO\s+authenticated\s+WITH\s+CHECK\s*\(\s*private\.is_sole_owner\(\)\s+AND\s+owner_id\s*=\s*auth\.uid\(\)\s*\)/i);
  assert.doesNotMatch(cleanUp, /CREATE\s+POLICY[^\n;]*ON\s+public\.ai_request_logs\s+FOR\s+(UPDATE|DELETE)/i);

  // Explicit verification for public.ai_consent_previews (SELECT-only for authenticated + immutability trigger)
  assert.ok(!loopTables.includes('ai_consent_previews'), 'ai_consent_previews must not receive full CRUD grants');
  assert.match(cleanUp, /REVOKE\s+ALL\s+ON\s+TABLE\s+public\.ai_consent_previews\s+FROM\s+PUBLIC,\s*anon,\s*authenticated/i);
  assert.match(cleanUp, /GRANT\s+SELECT\s+ON\s+TABLE\s+public\.ai_consent_previews\s+TO\s+authenticated/i);
  assert.doesNotMatch(cleanUp, /GRANT[^\n;]*(INSERT|UPDATE|DELETE)[^\n;]*ON\s+TABLE\s+public\.ai_consent_previews/i);
  assert.match(cleanUp, /ALTER\s+TABLE\s+public\.ai_consent_previews\s+ENABLE\s+ROW\s+LEVEL\s+SECURITY/i);
  assert.match(cleanUp, /ALTER\s+TABLE\s+public\.ai_consent_previews\s+FORCE\s+ROW\s+LEVEL\s+SECURITY/i);
  assert.match(cleanUp, /CREATE\s+POLICY\s+ai_consent_previews_select_owner\s+ON\s+public\.ai_consent_previews\s+FOR\s+SELECT\s+TO\s+authenticated\s+USING\s*\(\s*private\.is_sole_owner\(\)\s+AND\s+owner_id\s*=\s*auth\.uid\(\)\s*\)/i);
  assert.doesNotMatch(cleanUp, /CREATE\s+POLICY[^\n;]*ON\s+public\.ai_consent_previews\s+FOR\s+(INSERT|UPDATE|DELETE)/i);
});

test('Cambodia currency (USD/KHR only), integer minor units, Stage 1 compatibility, and date-only fidelity', () => {
  const tables = parseCreateTables(upSql);
  const cleanUp = stripSqlComments(upSql);

  assert.doesNotMatch(cleanUp, /\b(EUR|GBP)\b/);
  assert.doesNotMatch(cleanUp, /\b(FLOAT|REAL|DOUBLE\s+PRECISION|NUMERIC|DECIMAL)\b/i);

  const moneyTableNames = [
    'public.income_records',
    'public.expenses',
    'public.budgets',
    'public.allowance_sources',
    'public.allowance_records',
  ];
  for (const name of moneyTableNames) {
    const tbl = tables.find((t) => t.fullName === name)!;
    assert.ok(tbl, `Missing financial table ${name}`);
    assert.match(tbl.body, /_minor\s+BIGINT/i);
    assert.match(tbl.body, /currency\s+TEXT\s+NOT\s+NULL[\s\S]*?CHECK\s*\(\s*currency\s+IN\s*\(\s*'USD',\s*'KHR'\s*\)\s*\)/i);
  }

  const budgets = tables.find((t) => t.fullName === 'public.budgets')!;
  assert.ok(extractUniqueKeySets(budgets).includes('owner_id,category,currency'));

  // Course credits compatibility: non-negative integer without arbitrary <= 30 cap
  const academicSubjects = tables.find((t) => t.fullName === 'public.academic_subjects')!;
  assert.match(academicSubjects.body, /credits\s+INTEGER\s+NOT\s+NULL\s+DEFAULT\s+3\s+CHECK\s*\(\s*credits\s*>=\s*0\s*\)/i);
  assert.doesNotMatch(academicSubjects.body, /credits\s*<=\s*30/i);

  const expectedDateCols: Array<[string, string[]]> = [
    ['public.academic_subjects', ['next_due_date']],
    ['public.assignments', ['due_date']],
    ['public.personal_projects', ['deadline', 'updated_date']],
    ['public.tasks', ['due_date', 'created_date']],
    ['public.calendar_events', ['event_date']],
    ['public.income_records', ['received_date']],
    ['public.expenses', ['spent_date']],
    ['public.allowance_sources', ['start_date', 'end_date', 'paused_at', 'resumed_from_date', 'created_date', 'updated_date']],
    ['public.allowance_records', ['scheduled_date', 'received_date', 'created_date']],
    ['public.inbox_items', ['created_date']],
    ['public.habit_logs', ['completed_date']],
  ];

  for (const [tableName, cols] of expectedDateCols) {
    const tbl = tables.find((t) => t.fullName === tableName)!;
    for (const col of cols) {
      assert.match(
        tbl.body,
        new RegExp(`\\b${col}\\s+DATE\\b`, 'i'),
        `Column ${tableName}.${col} must be DATE to preserve YYYY-MM-DD without timezone conversion`
      );
    }
  }
});

test('Allowance constraints preserve Stage 1 manual records, history on deletion, and single-count ledger view', () => {
  const tables = parseCreateTables(upSql);
  const cleanUp = stripSqlComments(upSql);

  const allowanceRecords = tables.find((t) => t.fullName === 'public.allowance_records')!;
  assert.match(allowanceRecords.body, /ON\s+DELETE\s+SET\s+NULL\s*\(\s*source_id\s*\)/i);
  assert.match(allowanceRecords.body, /status\s*=\s*'received'[\s\S]*?received_amount_minor\s*>\s*0[\s\S]*?received_date\s+IS\s+NOT\s+NULL/i);
  assert.match(allowanceRecords.body, /status\s+IN\s*\(\s*'expected',\s*'skipped'\s*\)[\s\S]*?received_amount_minor\s+IS\s+NULL[\s\S]*?received_date\s+IS\s+NULL/i);

  // Manual records allow any non-empty Stage 1 period_key with source_id IS NULL
  assert.match(allowanceRecords.body, /\(\s*is_manual\s*=\s*TRUE\s+AND\s+source_id\s+IS\s+NULL\s*\)/i);
  assert.doesNotMatch(allowanceRecords.body, /period_key\s+LIKE\s+'manual:/i);
  assert.match(allowanceRecords.body, /is_manual\s*=\s*FALSE\s+AND\s+\(\s*source_id\s+IS\s+NOT\s+NULL\s+OR\s+status\s+IN\s*\(\s*'received',\s*'skipped'\s*\)\s*\)/i);

  assert.match(cleanUp, /CREATE\s+TRIGGER\s+trg_allowance_sources_cleanup_expected\s+BEFORE\s+DELETE\s+ON\s+public\.allowance_sources/i);
  assert.match(cleanUp, /DELETE\s+FROM\s+public\.allowance_records[\s\S]*?AND\s+status\s*=\s*'expected'/i);

  assert.match(cleanUp, /CREATE\s+UNIQUE\s+INDEX[^\n]*uq_allowance_records_scheduled_period\s+ON\s+public\.allowance_records\s*\(\s*owner_id,\s*source_id,\s*period_key\s*\)\s*WHERE\s+is_manual\s*=\s*FALSE\s+AND\s+source_id\s+IS\s+NOT\s+NULL/i);
  assert.match(cleanUp, /CREATE\s+UNIQUE\s+INDEX[^\n]*uq_allowance_records_manual_key\s+ON\s+public\.allowance_records\s*\(\s*owner_id,\s*period_key\s*\)\s*WHERE\s+is_manual\s*=\s*TRUE/i);

  assert.match(cleanUp, /CREATE\s+OR\s+REPLACE\s+VIEW\s+public\.financial_ledger_view\s+WITH\s*\(\s*security_invoker\s*=\s*true\s*\)/i);
  assert.match(cleanUp, /FROM\s+public\.allowance_records\s+ar\s+WHERE\s+ar\.status\s*=\s*'received'/i);
  assert.match(cleanUp, /REVOKE\s+ALL\s+ON\s+public\.financial_ledger_view\s+FROM\s+PUBLIC,\s*anon,\s*authenticated/i);
  assert.match(cleanUp, /GRANT\s+SELECT\s+ON\s+public\.financial_ledger_view\s+TO\s+authenticated/i);
});

test('AI consent previews store zero plaintext context, enforce immutability, and down migration reverses all objects', () => {
  const tables = parseCreateTables(upSql);
  const cleanUp = stripSqlComments(upSql);
  const cleanDown = stripSqlComments(downSql);

  const previewTable = tables.find((t) => t.fullName === 'public.ai_consent_previews')!;
  assert.doesNotMatch(previewTable.body, /\bcanonical_context\b/i);
  assert.match(previewTable.body, /\bprompt_sha256\b/i);
  assert.match(previewTable.body, /\bcontext_sha256\b/i);
  assert.match(previewTable.body, /\bselected_records\b/i);
  assert.match(previewTable.body, /\bconsumed_at\b/i);
  assert.match(previewTable.body, /expires_at\s*>\s*created_at/i);
  assert.match(previewTable.body, /selected_record_count\s*=\s*jsonb_array_length\s*\(\s*selected_records\s*\)/i);

  assert.match(
    cleanUp,
    /CREATE\s+OR\s+REPLACE\s+FUNCTION\s+private\.protect_ai_consent_preview_immutability\(\)[\s\S]*?SET\s+search_path\s*=\s*''/i
  );
  assert.match(
    cleanUp,
    /CREATE\s+TRIGGER\s+trg_ai_consent_previews_immutable\s+BEFORE\s+UPDATE\s+ON\s+public\.ai_consent_previews/i
  );

  // Down migration drops every object in complete reverse dependency order
  for (const tbl of tables) {
    assert.match(
      cleanDown,
      new RegExp(`DROP\\s+TABLE\\s+IF\\s+EXISTS\\s+${tbl.schema}\\.${tbl.name}\\s*;`, 'i'),
      `Down migration must drop table ${tbl.fullName}`
    );
  }
  assert.match(cleanDown, /DROP\s+VIEW\s+IF\s+EXISTS\s+public\.financial_ledger_view\s*;/i);
  assert.match(cleanDown, /DROP\s+TRIGGER\s+IF\s+EXISTS\s+trg_ai_consent_previews_immutable\s+ON\s+public\.ai_consent_previews\s*;/i);
  assert.match(cleanDown, /DROP\s+TRIGGER\s+IF\s+EXISTS\s+trg_allowance_sources_cleanup_expected\s+ON\s+public\.allowance_sources\s*;/i);
  assert.match(cleanDown, /DROP\s+FUNCTION\s+IF\s+EXISTS\s+private\.protect_ai_consent_preview_immutability\(\)\s*;/i);
  assert.match(cleanDown, /DROP\s+FUNCTION\s+IF\s+EXISTS\s+private\.cleanup_expected_allowance_on_source_delete\(\)\s*;/i);
  assert.match(cleanDown, /DROP\s+FUNCTION\s+IF\s+EXISTS\s+private\.is_sole_owner\(\)\s*;/i);
  assert.match(cleanDown, /DROP\s+FUNCTION\s+IF\s+EXISTS\s+private\.set_updated_at\(\)\s*;/i);
  assert.match(cleanDown, /DROP\s+SCHEMA\s+IF\s+EXISTS\s+private\s*;/i);

  const dropOrder = Array.from(cleanDown.matchAll(/DROP\s+TABLE\s+IF\s+EXISTS\s+([a-z0-9_]+\.[a-z0-9_]+)/gi)).map((m) =>
    m[1].toLowerCase()
  );
  const assertBefore = (child: string, parent: string) => {
    const childIdx = dropOrder.indexOf(child);
    const parentIdx = dropOrder.indexOf(parent);
    assert.ok(childIdx !== -1 && parentIdx !== -1, `Missing drop statement for ${child} or ${parent}`);
    assert.ok(childIdx < parentIdx, `${child} must be dropped before ${parent}`);
  };

  assertBefore('public.ai_messages', 'public.ai_request_logs');
  assertBefore('public.ai_messages', 'public.ai_conversations');
  assertBefore('public.ai_request_logs', 'public.ai_conversations');
  assertBefore('public.ai_request_logs', 'public.ai_consent_previews');
  assertBefore('public.habit_logs', 'public.habits');
  assertBefore('public.inbox_items', 'public.tasks');
  assertBefore('public.allowance_records', 'public.allowance_sources');
  assertBefore('public.project_tasks', 'public.personal_projects');
  assertBefore('public.project_tasks', 'public.tasks');
  assertBefore('public.assignments', 'public.academic_subjects');

  for (const batchChild of [
    'public.academic_subjects',
    'public.assignments',
    'public.personal_projects',
    'public.tasks',
    'public.calendar_events',
    'public.income_records',
    'public.expenses',
    'public.budgets',
    'public.allowance_sources',
    'public.allowance_records',
    'public.inbox_items',
    'public.habits',
    'public.habit_logs',
  ]) {
    assertBefore(batchChild, 'public.migration_batches');
  }
  assertBefore('public.migration_batches', 'public.owner_profile');
  assertBefore('public.owner_profile', 'private.owner_identity');
});
