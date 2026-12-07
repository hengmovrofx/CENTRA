import test from 'node:test';
import assert from 'node:assert/strict';

import {
  addMinorUnits,
  calculatePercentOfBudget,
  formatMinorCurrency,
  legacyAmountToMinorStrict,
  minorToInputString,
  parseMoneyInputToMinor,
  subtractMinorUnits,
  sumMinorUnits,
  sumMinorUnitsBigInt,
} from '../src/utils/money.ts';
import {
  generateExpectedOccurrencesForSource,
  syncAllowanceSchedule,
} from '../src/utils/allowanceSchedule.ts';
import {
  buildUnifiedFinancialLedger,
  computeAllCurrencySummaries,
} from '../src/utils/financeSummary.ts';
import { validateCentraExportPayload } from '../src/shared/contracts.ts';
import {
  LEGACY_STORAGE_KEY_V1,
  PRE_V2_RAW_BACKUP_KEY,
  STORAGE_KEY_V2,
  lifeOSRepository,
} from '../src/services/storage.ts';
import type { AllowanceSource, TransactionItem, UserPreferences } from '../src/types/lifeos.ts';

function setupMockLocalStorage(initial: Record<string, string> = {}) {
  const store = new Map<string, string>(Object.entries(initial));
  const mockLocalStorage = {
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
    removeItem(key: string) {
      store.delete(key);
    },
    clear() {
      store.clear();
    },
  };
  (globalThis as unknown as { window: { localStorage: typeof mockLocalStorage } }).window = {
    localStorage: mockLocalStorage,
  };
  return store;
}

const DEFAULT_PREFS: UserPreferences = {
  displayName: 'Owner',
  email: 'owner@centra.app',
  roleLabel: 'Owner',
  theme: 'light',
  currency: 'USD',
  weekStartsOnMonday: true,
};

test('USD & KHR exact minor-unit parsing, BigInt arithmetic, and formatting', () => {
  // Zero float drift (classic 0.1 + 0.2 = 0.30000000000000004 problem)
  const tenCents = parseMoneyInputToMinor('0.10', 'USD');
  const twentyCents = parseMoneyInputToMinor('0.20', 'USD');
  assert.equal(tenCents.ok, true);
  assert.equal(twentyCents.ok, true);
  if (tenCents.ok && twentyCents.ok) {
    const sum = addMinorUnits(tenCents.minor, twentyCents.minor);
    assert.equal(sum, 30);
    assert.equal(formatMinorCurrency(sum, 'USD'), '$0.30');
    assert.equal(subtractMinorUnits(sum, 10), 20);
  }

  // KHR whole Riel parsing and formatting
  const khrMeal = parseMoneyInputToMinor('15,000', 'KHR');
  assert.deepEqual(khrMeal, { ok: true, minor: 15000 });
  if (khrMeal.ok) {
    assert.equal(formatMinorCurrency(khrMeal.minor, 'KHR'), '៛15,000');
    assert.equal(minorToInputString(khrMeal.minor, 'KHR'), '15000');
  }

  // Rejects ambiguous precision rather than silently rounding
  assert.equal(parseMoneyInputToMinor('12.345', 'USD').ok, false);
  assert.equal(parseMoneyInputToMinor('1000.5', 'KHR').ok, false);
  assert.equal(parseMoneyInputToMinor('1000.00', 'KHR').ok, false);
  assert.equal(parseMoneyInputToMinor('1e5', 'USD').ok, false);
  assert.equal(parseMoneyInputToMinor('-5.00', 'USD').ok, false);
  assert.equal(legacyAmountToMinorStrict(12.345, 'USD').ok, false);
  assert.equal(legacyAmountToMinorStrict(64.8, 'USD').ok, true);

  // BigInt internal aggregation
  const bigTotal = sumMinorUnitsBigInt([Number.MAX_SAFE_INTEGER, 500]);
  assert.equal(bigTotal, BigInt(Number.MAX_SAFE_INTEGER) + 500n);
  assert.equal(formatMinorCurrency(125000n, 'USD', { compact: true }), '$1,250');
  assert.equal(calculatePercentOfBudget(4000, 10000), 40);
});

test('Allowance schedule: monthly clamping, leap years, and deduplication', () => {
  const monthlySource: AllowanceSource = {
    id: 'src-month',
    name: 'Monthly Stipend',
    amountMinor: 50000,
    currency: 'USD',
    frequency: 'monthly',
    startDate: '2024-01-31',
    status: 'active',
    createdAt: '2024-01-31',
    updatedAt: '2024-01-31',
  };

  const occurrences = generateExpectedOccurrencesForSource(monthlySource, '2025-03-31');
  const dates = occurrences.map((o) => o.scheduledDate);
  assert.deepEqual(dates.slice(0, 5), [
    '2024-01-31',
    '2024-02-29', // 2024 leap year
    '2024-03-31', // returns to 31st
    '2024-04-30', // clamped to 30 days
    '2024-05-31',
  ]);
  // 2025 non-leap February is clamped to Feb 28
  assert.equal(dates[13], '2025-02-28');
  assert.equal(dates[14], '2025-03-31');

  // Repeated sync produces zero duplicates
  const firstSync = syncAllowanceSchedule([monthlySource], [], '2024-03-31');
  assert.equal(firstSync.addedCount, 3);
  const secondSync = syncAllowanceSchedule([monthlySource], firstSync.records, '2024-03-31');
  assert.equal(secondSync.addedCount, 0);
  assert.equal(secondSync.records.length, 3);
});

test('Allowance pause/resume does NOT backfill missed occurrences during paused periods', () => {
  const dailySource: AllowanceSource = {
    id: 'src-daily',
    name: 'Daily Lunch Allowance',
    amountMinor: 20000,
    currency: 'KHR',
    frequency: 'daily',
    startDate: '2026-12-01',
    status: 'active',
    createdAt: '2026-12-01',
    updatedAt: '2026-12-01',
  };

  // Sync Dec 1..3
  const step1 = syncAllowanceSchedule([dailySource], [], '2026-12-03');
  assert.deepEqual(
    step1.records.map((r) => r.scheduledDate).sort(),
    ['2026-12-01', '2026-12-02', '2026-12-03']
  );

  // Pause on Dec 3; sync on Dec 10 must add 0 records
  const pausedSource: AllowanceSource = {
    ...dailySource,
    status: 'paused',
    pausedAt: '2026-12-03',
  };
  const step2 = syncAllowanceSchedule([pausedSource], step1.records, '2026-12-10');
  assert.equal(step2.addedCount, 0);

  // Resume explicitly from Dec 10; sync on Dec 12 must generate Dec 10, 11, 12 ONLY (never Dec 4..9!)
  const resumedSource: AllowanceSource = {
    ...pausedSource,
    status: 'active',
    pausedAt: undefined,
    resumedFromDate: '2026-12-10',
  };
  const step3 = syncAllowanceSchedule([resumedSource], step2.records, '2026-12-12');
  assert.equal(step3.addedCount, 3);
  const allDates = step3.records.map((r) => r.scheduledDate).sort();
  assert.deepEqual(allDates, [
    '2026-12-01',
    '2026-12-02',
    '2026-12-03',
    '2026-12-10',
    '2026-12-11',
    '2026-12-12',
  ]);
});

test('Expected vs received allowances: zero double-counting & separate USD/KHR totals', () => {
  const transactions: TransactionItem[] = [
    {
      id: 'tx-usd-inc',
      title: 'Stipend',
      amountMinor: 100000, // $1,000.00
      currency: 'USD',
      type: 'income',
      category: 'Income',
      date: '2026-12-01',
      account: 'ABA USD',
    },
    {
      id: 'tx-usd-exp',
      title: 'Rent',
      amountMinor: 40000, // $400.00
      currency: 'USD',
      type: 'expense',
      category: 'Housing',
      date: '2026-12-06',
      account: 'ABA USD',
    },
    {
      id: 'tx-khr-exp',
      title: 'Coffee',
      amountMinor: 12000, // ៛12,000
      currency: 'KHR',
      type: 'expense',
      category: 'Food & Dining',
      date: '2026-12-06',
      account: 'ABA KHQR',
    },
  ];

  const records = [
    // Expected USD allowance: MUST NOT affect income or balance
    {
      id: 'rec-1',
      sourceId: 'src-1',
      sourceNameSnapshot: 'USD Allowance',
      currency: 'USD' as const,
      periodKey: '2026-12',
      scheduledDate: '2026-12-01',
      expectedAmountMinor: 25000,
      receivedAmountMinor: null,
      receivedDate: null,
      status: 'expected' as const,
      isManual: false,
      createdAt: '2026-12-01',
    },
    // Received KHR allowance: counted ONCE in KHR income and ledger
    {
      id: 'rec-2',
      sourceId: 'src-2',
      sourceNameSnapshot: 'KHR Meal Allowance',
      currency: 'KHR' as const,
      periodKey: '2026-12-06',
      scheduledDate: '2026-12-06',
      expectedAmountMinor: 50000,
      receivedAmountMinor: 60000,
      receivedDate: '2026-12-06',
      status: 'received' as const,
      isManual: false,
      createdAt: '2026-12-06',
    },
  ];

  const summaries = computeAllCurrencySummaries(transactions, records, [], '2026-12-06');

  // USD: $1,000 income - $400 expense = $600 (expected $250 allowance excluded from balance)
  assert.equal(summaries.USD.totalIncomeMinor, 100000);
  assert.equal(summaries.USD.totalExpensesMinor, 40000);
  assert.equal(summaries.USD.availableBalanceMinor, 60000);
  assert.equal(summaries.USD.pendingExpectedAllowanceMinor, 25000);

  // KHR: ៛60,000 received allowance - ៛12,000 expense = ៛48,000
  assert.equal(summaries.KHR.allowanceIncomeMinor, 60000);
  assert.equal(summaries.KHR.totalIncomeMinor, 60000);
  assert.equal(summaries.KHR.totalExpensesMinor, 12000);
  assert.equal(summaries.KHR.availableBalanceMinor, 48000);

  // Unified ledger contains 3 transactions + 1 received allowance = 4 entries (expected excluded)
  const ledger = buildUnifiedFinancialLedger(transactions, records);
  assert.equal(ledger.length, 4);
  assert.equal(ledger.filter((l) => l.originKind === 'allowance').length, 1);
  assert.equal(sumMinorUnits(ledger.filter((l) => l.currency === 'KHR' && l.type === 'income').map((l) => l.amountMinor)), 60000);
});

test('Legacy v1 preservation, strict precision rejection, and v2 export/import roundtrip', () => {
  // 1. Valid v1 USD data migrates cleanly and preserves raw v1 backup untouched
  const validV1 = {
    version: 1,
    preferences: { ...DEFAULT_PREFS, currency: 'USD' },
    tasks: [],
    projects: [],
    transactions: [
      {
        id: 'tx-v1',
        title: 'Groceries',
        amount: 64.8,
        type: 'expense',
        category: 'Food & Dining',
        date: '2026-12-05',
        account: 'Card',
      },
    ],
    budgets: [{ category: 'Food & Dining', monthlyLimit: 400 }],
    inbox: [],
    schedule: [],
    courses: [],
    habits: [],
  };
  const validV1Raw = JSON.stringify(validV1);
  const store1 = setupMockLocalStorage({ [LEGACY_STORAGE_KEY_V1]: validV1Raw });

  const loaded1 = lifeOSRepository.loadState();
  assert.equal(store1.get(PRE_V2_RAW_BACKUP_KEY), validV1Raw);
  assert.equal(store1.get(LEGACY_STORAGE_KEY_V1), validV1Raw);
  assert.ok(store1.get(STORAGE_KEY_V2));
  assert.equal(loaded1.version, 2);
  assert.equal(loaded1.transactions[0].amountMinor, 6480);
  assert.equal(loaded1.transactions[0].currency, 'USD');
  assert.equal(loaded1.budgets[0].monthlyLimitMinor, 40000);
  assert.equal(lifeOSRepository.getMigrationNotice(), null);

  // Export / Import roundtrip
  const reimported = validateCentraExportPayload(JSON.parse(JSON.stringify(loaded1)), DEFAULT_PREFS);
  assert.equal(reimported.valid, true);
  assert.equal(reimported.normalizedState?.transactions[0].amountMinor, 6480);

  // 2. Ambiguous v1 data (3 decimal places or unsupported EUR) MUST reject without silent rounding & preserve raw backup
  const ambiguousV1 = {
    ...validV1,
    transactions: [
      {
        id: 'tx-bad',
        title: 'Ambiguous Precision',
        amount: 12.345,
        type: 'expense',
        category: 'Other',
        date: '2026-12-05',
        account: 'Cash',
      },
    ],
  };
  const ambiguousRaw = JSON.stringify(ambiguousV1);
  const store2 = setupMockLocalStorage({ [LEGACY_STORAGE_KEY_V1]: ambiguousRaw });

  lifeOSRepository.loadState();
  assert.equal(store2.get(PRE_V2_RAW_BACKUP_KEY), ambiguousRaw);
  assert.equal(store2.get(LEGACY_STORAGE_KEY_V1), ambiguousRaw);
  assert.equal(store2.get(STORAGE_KEY_V2), undefined);
  assert.ok(lifeOSRepository.getMigrationNotice()?.includes('paused'));

  const eurPayload = validateCentraExportPayload(
    { ...validV1, preferences: { ...DEFAULT_PREFS, currency: 'EUR' } },
    DEFAULT_PREFS
  );
  assert.equal(eurPayload.valid, false);
  assert.ok(eurPayload.errors[0].includes('EUR'));

  // 3. Allowance record status invariants on import
  const badReceived = validateCentraExportPayload(
    {
      ...loaded1,
      allowanceRecords: [
        {
          id: 'bad-rec',
          sourceId: null,
          sourceNameSnapshot: 'Invalid',
          currency: 'USD',
          periodKey: '2026-12',
          scheduledDate: '2026-12-01',
          expectedAmountMinor: 1000,
          receivedAmountMinor: null,
          receivedDate: null,
          status: 'received',
          isManual: true,
          createdAt: '2026-12-01',
        },
      ],
    },
    DEFAULT_PREFS
  );
  assert.equal(badReceived.valid, false);
});
