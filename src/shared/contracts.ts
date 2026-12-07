import type {
  AcademicCourse,
  AllowanceFrequency,
  AllowanceRecord,
  AllowanceRecordStatus,
  AllowanceSource,
  AllowanceSourceStatus,
  BudgetCategoryLimit,
  CurrencyCode,
  ExpenseCategory,
  HabitItem,
  InboxItem,
  LifeOSState,
  ProjectItem,
  ScheduleEvent,
  TaskItem,
  TransactionItem,
  UserPreferences,
} from '../types/lifeos.ts';
import { isSupportedCurrency, legacyAmountToMinorStrict } from '../utils/money.ts';
import { parseISODateTuple } from '../utils/allowanceSchedule.ts';

export interface MigrationVerificationReport {
  valid: boolean;
  errors: string[];
  duplicatesSkipped: number;
  counts: {
    tasks: number;
    projects: number;
    transactions: number;
    budgets: number;
    allowanceSources: number;
    allowanceRecords: number;
    inbox: number;
    schedule: number;
    courses: number;
    habits: number;
  };
  normalizedState: LifeOSState | null;
}

const VALID_PRIORITIES = new Set(['low', 'medium', 'high']);
const VALID_TASK_CATEGORIES = new Set(['Personal', 'Work', 'Academic', 'Finance', 'Health']);
const VALID_PROJECT_STATUS = new Set(['Active', 'Planning', 'On Hold', 'Completed']);
const VALID_EXPENSE_CATEGORIES = new Set<ExpenseCategory>([
  'Housing',
  'Food & Dining',
  'Transport',
  'Software & Tools',
  'Books & Study',
  'Health',
  'Other',
]);
const VALID_INBOX_KINDS = new Set(['idea', 'note', 'reminder']);
const VALID_INBOX_STATUS = new Set(['unorganized', 'organized', 'archived']);
const VALID_EVENT_CATEGORIES = new Set(['Deep Work', 'Academic', 'Meeting', 'Personal']);
const VALID_ALLOWANCE_FREQUENCIES = new Set<AllowanceFrequency>([
  'daily',
  'weekly',
  'monthly',
  'one_time',
]);
const VALID_ALLOWANCE_SOURCE_STATUS = new Set<AllowanceSourceStatus>(['active', 'paused']);
const VALID_ALLOWANCE_RECORD_STATUS = new Set<AllowanceRecordStatus>([
  'expected',
  'received',
  'skipped',
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asTrimmedString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value.trim() : fallback;
}

function emptyCounts() {
  return {
    tasks: 0,
    projects: 0,
    transactions: 0,
    budgets: 0,
    allowanceSources: 0,
    allowanceRecords: 0,
    inbox: 0,
    schedule: 0,
    courses: 0,
    habits: 0,
  };
}

function deduplicateByIdAndKey<T extends { id: string }>(
  items: T[],
  keyFn: (item: T) => string | null
): { unique: T[]; skipped: number } {
  const seenIds = new Set<string>();
  const seenKeys = new Set<string>();
  const unique: T[] = [];
  let skipped = 0;

  for (const item of items) {
    const contentKey = keyFn(item);
    if (seenIds.has(item.id) || (contentKey !== null && seenKeys.has(contentKey))) {
      skipped += 1;
      continue;
    }
    seenIds.add(item.id);
    if (contentKey !== null) seenKeys.add(contentKey);
    unique.push(item);
  }
  return { unique, skipped };
}

export function validateCentraExportPayload(
  raw: unknown,
  fallbackPreferences: UserPreferences
): MigrationVerificationReport {
  const errors: string[] = [];

  if (!isRecord(raw)) {
    return {
      valid: false,
      errors: ['Payload must be a JSON object.'],
      duplicatesSkipped: 0,
      counts: emptyCounts(),
      normalizedState: null,
    };
  }

  const requiredArrays = [
    'tasks',
    'projects',
    'transactions',
    'budgets',
    'inbox',
    'schedule',
    'courses',
    'habits',
  ] as const;

  for (const field of requiredArrays) {
    if (!Array.isArray(raw[field])) {
      errors.push(`Missing or invalid "${field}" array.`);
    }
  }

  if (raw.allowanceSources !== undefined && !Array.isArray(raw.allowanceSources)) {
    errors.push('Invalid "allowanceSources" field: expected an array.');
  }
  if (raw.allowanceRecords !== undefined && !Array.isArray(raw.allowanceRecords)) {
    errors.push('Invalid "allowanceRecords" field: expected an array.');
  }

  if (errors.length > 0) {
    return {
      valid: false,
      errors,
      duplicatesSkipped: 0,
      counts: emptyCounts(),
      normalizedState: null,
    };
  }

  const rawPrefs = isRecord(raw.preferences) ? raw.preferences : {};
  let defaultCurrency: CurrencyCode = 'USD';
  if (rawPrefs.currency !== undefined) {
    if (isSupportedCurrency(rawPrefs.currency)) {
      defaultCurrency = rawPrefs.currency;
    } else {
      errors.push(
        `Unsupported currency "${String(rawPrefs.currency)}". CENTRA supports USD and KHR only.`
      );
    }
  }

  const preferences: UserPreferences = {
    displayName:
      asTrimmedString(rawPrefs.displayName, fallbackPreferences.displayName) ||
      fallbackPreferences.displayName,
    email: asTrimmedString(rawPrefs.email, fallbackPreferences.email) || fallbackPreferences.email,
    roleLabel: asTrimmedString(rawPrefs.roleLabel, fallbackPreferences.roleLabel),
    theme: rawPrefs.theme === 'dark' ? 'dark' : 'light',
    currency: defaultCurrency,
    weekStartsOnMonday:
      typeof rawPrefs.weekStartsOnMonday === 'boolean'
        ? rawPrefs.weekStartsOnMonday
        : fallbackPreferences.weekStartsOnMonday,
  };

  let duplicatesSkipped = 0;

  const parsedProjects: ProjectItem[] = [];
  for (const entry of raw.projects as unknown[]) {
    if (!isRecord(entry)) continue;
    const id = asTrimmedString(entry.id);
    const name = asTrimmedString(entry.name);
    if (!id || !name) continue;
    parsedProjects.push({
      id,
      name,
      description: asTrimmedString(entry.description),
      status: VALID_PROJECT_STATUS.has(String(entry.status))
        ? (entry.status as ProjectItem['status'])
        : 'Active',
      progress:
        typeof entry.progress === 'number'
          ? Math.max(0, Math.min(100, Math.round(entry.progress)))
          : 0,
      deadline: asTrimmedString(entry.deadline, new Date().toISOString().slice(0, 10)),
      area: asTrimmedString(entry.area, 'Personal'),
      updatedAt: asTrimmedString(entry.updatedAt, new Date().toISOString().slice(0, 10)),
    });
  }
  const projDedup = deduplicateByIdAndKey(
    parsedProjects,
    (p) => `${p.name.toLowerCase()}|${p.deadline}`
  );
  duplicatesSkipped += projDedup.skipped;

  const validProjectIds = new Set(projDedup.unique.map((p) => p.id));

  const parsedTasks: TaskItem[] = [];
  for (const entry of raw.tasks as unknown[]) {
    if (!isRecord(entry)) continue;
    const id = asTrimmedString(entry.id);
    const title = asTrimmedString(entry.title);
    if (!id || !title) continue;
    const projectId = asTrimmedString(entry.projectId);
    parsedTasks.push({
      id,
      title,
      notes: asTrimmedString(entry.notes) || undefined,
      completed: Boolean(entry.completed),
      priority: VALID_PRIORITIES.has(String(entry.priority))
        ? (entry.priority as TaskItem['priority'])
        : 'medium',
      dueDate: asTrimmedString(entry.dueDate, new Date().toISOString().slice(0, 10)),
      category: VALID_TASK_CATEGORIES.has(String(entry.category))
        ? (entry.category as TaskItem['category'])
        : 'Personal',
      projectId: projectId && validProjectIds.has(projectId) ? projectId : undefined,
      createdAt: asTrimmedString(entry.createdAt, new Date().toISOString().slice(0, 10)),
    });
  }
  const taskDedup = deduplicateByIdAndKey(
    parsedTasks,
    (t) => `${t.title.toLowerCase()}|${t.dueDate}|${t.category}`
  );
  duplicatesSkipped += taskDedup.skipped;

  // Transactions (supports v2 integer amountMinor OR strict v1 decimal conversion)
  const parsedTx: TransactionItem[] = [];
  for (let i = 0; i < (raw.transactions as unknown[]).length; i++) {
    const entry = (raw.transactions as unknown[])[i];
    if (!isRecord(entry)) {
      errors.push(`Transaction #${i + 1} is not an object.`);
      continue;
    }
    const id = asTrimmedString(entry.id);
    const title = asTrimmedString(entry.title);
    if (!id || !title) {
      errors.push(`Transaction #${i + 1} is missing an id or title.`);
      continue;
    }

    let txCurrency: CurrencyCode = defaultCurrency;
    if (entry.currency !== undefined) {
      if (!isSupportedCurrency(entry.currency)) {
        errors.push(
          `Transaction "${title}": unsupported currency "${String(entry.currency)}".`
        );
        continue;
      }
      txCurrency = entry.currency;
    }

    let amountMinor: number | null = null;
    if (entry.amountMinor !== undefined) {
      if (
        typeof entry.amountMinor === 'number' &&
        Number.isSafeInteger(entry.amountMinor) &&
        entry.amountMinor > 0
      ) {
        amountMinor = entry.amountMinor;
      } else {
        errors.push(`Transaction "${title}": amountMinor must be a positive safe integer.`);
        continue;
      }
    } else if (entry.amount !== undefined) {
      const converted = legacyAmountToMinorStrict(entry.amount, txCurrency);
      if (!converted.ok) {
        errors.push(`Transaction "${title}": ${converted.error}`);
        continue;
      }
      amountMinor = converted.minor;
    } else {
      errors.push(`Transaction "${title}": missing amountMinor or amount.`);
      continue;
    }

    const type = entry.type === 'income' ? 'income' : 'expense';
    const rawCat = asTrimmedString(entry.category, 'Other');
    const dateStr = asTrimmedString(entry.date, new Date().toISOString().slice(0, 10));
    if (!parseISODateTuple(dateStr)) {
      errors.push(`Transaction "${title}": invalid date "${dateStr}".`);
      continue;
    }

    parsedTx.push({
      id,
      title,
      amountMinor,
      currency: txCurrency,
      type,
      category:
        type === 'income'
          ? 'Income'
          : VALID_EXPENSE_CATEGORIES.has(rawCat as ExpenseCategory)
            ? (rawCat as ExpenseCategory)
            : 'Other',
      date: dateStr,
      account: asTrimmedString(entry.account, 'Checking'),
      notes: asTrimmedString(entry.notes) || undefined,
    });
  }
  const txDedup = deduplicateByIdAndKey(
    parsedTx,
    (tx) => `${tx.title.toLowerCase()}|${tx.amountMinor}|${tx.currency}|${tx.type}|${tx.date}`
  );
  duplicatesSkipped += txDedup.skipped;

  // Budgets (per-category, per-currency)
  const budgetMap = new Map<string, BudgetCategoryLimit>();
  for (let i = 0; i < (raw.budgets as unknown[]).length; i++) {
    const entry = (raw.budgets as unknown[])[i];
    if (!isRecord(entry)) continue;
    const cat = asTrimmedString(entry.category) as ExpenseCategory;
    if (!VALID_EXPENSE_CATEGORIES.has(cat)) continue;

    let bCurrency: CurrencyCode = defaultCurrency;
    if (entry.currency !== undefined) {
      if (!isSupportedCurrency(entry.currency)) {
        errors.push(`Budget "${cat}": unsupported currency "${String(entry.currency)}".`);
        continue;
      }
      bCurrency = entry.currency;
    }

    let monthlyLimitMinor: number;
    if (entry.monthlyLimitMinor !== undefined) {
      if (
        typeof entry.monthlyLimitMinor === 'number' &&
        Number.isSafeInteger(entry.monthlyLimitMinor) &&
        entry.monthlyLimitMinor >= 0
      ) {
        monthlyLimitMinor = entry.monthlyLimitMinor;
      } else {
        errors.push(`Budget "${cat}" (${bCurrency}): invalid monthlyLimitMinor.`);
        continue;
      }
    } else if (entry.monthlyLimit !== undefined) {
      const converted = legacyAmountToMinorStrict(entry.monthlyLimit, bCurrency, {
        allowZero: true,
      });
      if (!converted.ok) {
        errors.push(`Budget "${cat}" (${bCurrency}): ${converted.error}`);
        continue;
      }
      monthlyLimitMinor = converted.minor;
    } else {
      continue;
    }

    const dedupKey = `${cat}::${bCurrency}`;
    if (budgetMap.has(dedupKey)) {
      duplicatesSkipped += 1;
      continue;
    }
    budgetMap.set(dedupKey, {
      category: cat,
      currency: bCurrency,
      monthlyLimitMinor,
    });
  }
  const budgets = Array.from(budgetMap.values());

  // Allowance Sources
  const parsedAllowanceSources: AllowanceSource[] = [];
  if (Array.isArray(raw.allowanceSources)) {
    for (let i = 0; i < raw.allowanceSources.length; i++) {
      const entry = raw.allowanceSources[i];
      if (!isRecord(entry)) {
        errors.push(`Allowance source #${i + 1} is not an object.`);
        continue;
      }
      const id = asTrimmedString(entry.id);
      const name = asTrimmedString(entry.name);
      if (!id || !name) {
        errors.push(`Allowance source #${i + 1} missing id or name.`);
        continue;
      }
      if (!isSupportedCurrency(entry.currency)) {
        errors.push(`Allowance source "${name}": unsupported currency "${String(entry.currency)}".`);
        continue;
      }
      if (
        typeof entry.amountMinor !== 'number' ||
        !Number.isSafeInteger(entry.amountMinor) ||
        entry.amountMinor <= 0
      ) {
        errors.push(`Allowance source "${name}": amountMinor must be a positive safe integer.`);
        continue;
      }
      const frequency = asTrimmedString(entry.frequency) as AllowanceFrequency;
      if (!VALID_ALLOWANCE_FREQUENCIES.has(frequency)) {
        errors.push(`Allowance source "${name}": invalid frequency.`);
        continue;
      }
      const startDate = asTrimmedString(entry.startDate);
      if (!parseISODateTuple(startDate)) {
        errors.push(`Allowance source "${name}": invalid startDate.`);
        continue;
      }
      const endDate = asTrimmedString(entry.endDate) || undefined;
      if (endDate && (!parseISODateTuple(endDate) || endDate < startDate)) {
        errors.push(`Allowance source "${name}": invalid endDate.`);
        continue;
      }
      const status = asTrimmedString(entry.status, 'active') as AllowanceSourceStatus;
      if (!VALID_ALLOWANCE_SOURCE_STATUS.has(status)) {
        errors.push(`Allowance source "${name}": invalid status.`);
        continue;
      }
      const pausedAt = asTrimmedString(entry.pausedAt) || undefined;
      if (pausedAt && !parseISODateTuple(pausedAt)) {
        errors.push(`Allowance source "${name}": invalid pausedAt date.`);
        continue;
      }
      const resumedFromDate = asTrimmedString(entry.resumedFromDate) || undefined;
      if (resumedFromDate && !parseISODateTuple(resumedFromDate)) {
        errors.push(`Allowance source "${name}": invalid resumedFromDate.`);
        continue;
      }

      parsedAllowanceSources.push({
        id,
        name,
        amountMinor: entry.amountMinor,
        currency: entry.currency,
        frequency,
        startDate,
        endDate,
        status,
        pausedAt,
        resumedFromDate,
        notes: asTrimmedString(entry.notes) || undefined,
        createdAt: asTrimmedString(entry.createdAt, startDate),
        updatedAt: asTrimmedString(entry.updatedAt, startDate),
      });
    }
  }
  const sourceDedup = deduplicateByIdAndKey(parsedAllowanceSources, () => null);
  duplicatesSkipped += sourceDedup.skipped;

  // Allowance Records (with strict status invariants)
  const parsedAllowanceRecords: AllowanceRecord[] = [];
  if (Array.isArray(raw.allowanceRecords)) {
    for (let i = 0; i < raw.allowanceRecords.length; i++) {
      const entry = raw.allowanceRecords[i];
      if (!isRecord(entry)) {
        errors.push(`Allowance record #${i + 1} is not an object.`);
        continue;
      }
      const id = asTrimmedString(entry.id);
      const sourceNameSnapshot = asTrimmedString(entry.sourceNameSnapshot);
      const periodKey = asTrimmedString(entry.periodKey);
      const scheduledDate = asTrimmedString(entry.scheduledDate);
      if (!id || !sourceNameSnapshot || !periodKey || !parseISODateTuple(scheduledDate)) {
        errors.push(`Allowance record #${i + 1} is missing required identity or schedule fields.`);
        continue;
      }
      if (!isSupportedCurrency(entry.currency)) {
        errors.push(`Allowance record "${sourceNameSnapshot}": unsupported currency.`);
        continue;
      }
      if (
        typeof entry.expectedAmountMinor !== 'number' ||
        !Number.isSafeInteger(entry.expectedAmountMinor) ||
        entry.expectedAmountMinor <= 0
      ) {
        errors.push(`Allowance record "${sourceNameSnapshot}": invalid expectedAmountMinor.`);
        continue;
      }
      const status = asTrimmedString(entry.status) as AllowanceRecordStatus;
      if (!VALID_ALLOWANCE_RECORD_STATUS.has(status)) {
        errors.push(`Allowance record "${sourceNameSnapshot}": invalid status.`);
        continue;
      }

      const rawReceivedAmt = entry.receivedAmountMinor ?? null;
      const rawReceivedDate =
        typeof entry.receivedDate === 'string' && entry.receivedDate.trim()
          ? entry.receivedDate.trim()
          : null;

      if (status === 'received') {
        if (
          typeof rawReceivedAmt !== 'number' ||
          !Number.isSafeInteger(rawReceivedAmt) ||
          rawReceivedAmt <= 0 ||
          !rawReceivedDate ||
          !parseISODateTuple(rawReceivedDate)
        ) {
          errors.push(
            `Allowance record "${sourceNameSnapshot}": received status requires positive receivedAmountMinor and valid receivedDate.`
          );
          continue;
        }
      } else if (rawReceivedAmt !== null || rawReceivedDate !== null) {
        errors.push(
          `Allowance record "${sourceNameSnapshot}": ${status} status must not include receivedAmountMinor or receivedDate.`
        );
        continue;
      }

      const sourceId =
        entry.sourceId === null || entry.sourceId === undefined
          ? null
          : asTrimmedString(entry.sourceId) || null;

      parsedAllowanceRecords.push({
        id,
        sourceId,
        sourceNameSnapshot,
        currency: entry.currency,
        periodKey,
        scheduledDate,
        expectedAmountMinor: entry.expectedAmountMinor,
        receivedAmountMinor: status === 'received' ? (rawReceivedAmt as number) : null,
        receivedDate: status === 'received' ? rawReceivedDate : null,
        status,
        isManual: Boolean(entry.isManual),
        notes: asTrimmedString(entry.notes) || undefined,
        createdAt: asTrimmedString(entry.createdAt, scheduledDate),
      });
    }
  }
  const recordDedup = deduplicateByIdAndKey(parsedAllowanceRecords, (r) =>
    r.sourceId ? `${r.sourceId}::${r.periodKey}` : null
  );
  duplicatesSkipped += recordDedup.skipped;

  const parsedInbox: InboxItem[] = [];
  for (const entry of raw.inbox as unknown[]) {
    if (!isRecord(entry)) continue;
    const id = asTrimmedString(entry.id);
    const content = asTrimmedString(entry.content);
    if (!id || !content) continue;
    parsedInbox.push({
      id,
      content,
      kind: VALID_INBOX_KINDS.has(String(entry.kind))
        ? (entry.kind as InboxItem['kind'])
        : 'idea',
      status: VALID_INBOX_STATUS.has(String(entry.status))
        ? (entry.status as InboxItem['status'])
        : 'unorganized',
      tag: asTrimmedString(entry.tag) || undefined,
      createdAt: asTrimmedString(entry.createdAt, new Date().toISOString().slice(0, 10)),
    });
  }
  const inboxDedup = deduplicateByIdAndKey(
    parsedInbox,
    (i) => `${i.content.toLowerCase()}|${i.createdAt}`
  );
  duplicatesSkipped += inboxDedup.skipped;

  const parsedSchedule: ScheduleEvent[] = [];
  for (const entry of raw.schedule as unknown[]) {
    if (!isRecord(entry)) continue;
    const id = asTrimmedString(entry.id);
    const title = asTrimmedString(entry.title);
    if (!id || !title) continue;
    parsedSchedule.push({
      id,
      title,
      date: asTrimmedString(entry.date, new Date().toISOString().slice(0, 10)),
      startTime: asTrimmedString(entry.startTime, '09:00'),
      endTime: asTrimmedString(entry.endTime, '10:00'),
      location: asTrimmedString(entry.location) || undefined,
      category: VALID_EVENT_CATEGORIES.has(String(entry.category))
        ? (entry.category as ScheduleEvent['category'])
        : 'Deep Work',
    });
  }
  const scheduleDedup = deduplicateByIdAndKey(
    parsedSchedule,
    (e) => `${e.title.toLowerCase()}|${e.date}|${e.startTime}`
  );
  duplicatesSkipped += scheduleDedup.skipped;

  const parsedCourses: AcademicCourse[] = [];
  for (const entry of raw.courses as unknown[]) {
    if (!isRecord(entry)) continue;
    const id = asTrimmedString(entry.id);
    const code = asTrimmedString(entry.code);
    const title = asTrimmedString(entry.title);
    if (!id || !code || !title) continue;
    parsedCourses.push({
      id,
      code,
      title,
      instructor: asTrimmedString(entry.instructor),
      credits: typeof entry.credits === 'number' ? Math.max(0, entry.credits) : 3,
      currentGrade: asTrimmedString(entry.currentGrade, 'A'),
      schedule: asTrimmedString(entry.schedule),
      nextDeliverable: asTrimmedString(entry.nextDeliverable),
      nextDueDate: asTrimmedString(entry.nextDueDate, new Date().toISOString().slice(0, 10)),
    });
  }
  const courseDedup = deduplicateByIdAndKey(
    parsedCourses,
    (c) => `${c.code.toLowerCase()}|${c.title.toLowerCase()}`
  );
  duplicatesSkipped += courseDedup.skipped;

  const parsedHabits: HabitItem[] = [];
  for (const entry of raw.habits as unknown[]) {
    if (!isRecord(entry)) continue;
    const id = asTrimmedString(entry.id);
    const name = asTrimmedString(entry.name);
    if (!id || !name) continue;
    const rawDates = Array.isArray(entry.completedDates) ? entry.completedDates : [];
    const uniqueDates = Array.from(
      new Set(rawDates.filter((d): d is string => typeof d === 'string' && d.trim().length > 0))
    );
    parsedHabits.push({
      id,
      name,
      frequencyLabel: asTrimmedString(entry.frequencyLabel, 'Daily'),
      targetDaysPerWeek:
        typeof entry.targetDaysPerWeek === 'number'
          ? Math.max(1, Math.min(7, Math.round(entry.targetDaysPerWeek)))
          : 5,
      completedDates: uniqueDates,
    });
  }
  const habitDedup = deduplicateByIdAndKey(parsedHabits, (h) => h.name.toLowerCase());
  duplicatesSkipped += habitDedup.skipped;

  if (errors.length > 0) {
    return {
      valid: false,
      errors,
      duplicatesSkipped,
      counts: emptyCounts(),
      normalizedState: null,
    };
  }

  const normalizedState: LifeOSState = {
    version: 2,
    preferences,
    tasks: taskDedup.unique,
    projects: projDedup.unique,
    transactions: txDedup.unique,
    budgets,
    allowanceSources: sourceDedup.unique,
    allowanceRecords: recordDedup.unique,
    inbox: inboxDedup.unique,
    schedule: scheduleDedup.unique,
    courses: courseDedup.unique,
    habits: habitDedup.unique,
  };

  return {
    valid: true,
    errors: [],
    duplicatesSkipped,
    counts: {
      tasks: normalizedState.tasks.length,
      projects: normalizedState.projects.length,
      transactions: normalizedState.transactions.length,
      budgets: normalizedState.budgets.length,
      allowanceSources: normalizedState.allowanceSources.length,
      allowanceRecords: normalizedState.allowanceRecords.length,
      inbox: normalizedState.inbox.length,
      schedule: normalizedState.schedule.length,
      courses: normalizedState.courses.length,
      habits: normalizedState.habits.length,
    },
    normalizedState,
  };
}
