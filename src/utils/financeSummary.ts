import type {
  AllowanceRecord,
  BudgetCategoryLimit,
  CurrencyCode,
  ExpenseCategory,
  TransactionItem,
} from '../types/lifeos.ts';
import { addMinorUnits, subtractMinorUnits, sumMinorUnits } from './money.ts';

export interface CurrencyFinanceSummary {
  currency: CurrencyCode;
  transactionIncomeMinor: number;
  allowanceIncomeMinor: number;
  totalIncomeMinor: number;
  totalExpensesMinor: number;
  availableBalanceMinor: number;
  todaySpendingMinor: number;
  todayExpenseCount: number;
  totalBudgetTargetMinor: number;
  monthlyAllowanceReceivedMinor: number;
  yearlyAllowanceReceivedMinor: number;
  pendingExpectedAllowanceMinor: number;
  pendingExpectedAllowanceCount: number;
}

export interface UnifiedLedgerEntry {
  id: string;
  originKind: 'transaction' | 'allowance';
  originId: string;
  title: string;
  type: 'income' | 'expense';
  categoryLabel: string;
  accountLabel: string;
  date: string;
  amountMinor: number;
  currency: CurrencyCode;
  isManualAllowance?: boolean;
}

export function computeCurrencySummary(
  currency: CurrencyCode,
  transactions: readonly TransactionItem[],
  allowanceRecords: readonly AllowanceRecord[],
  budgets: readonly BudgetCategoryLimit[],
  todayISO: string
): CurrencyFinanceSummary {
  const monthPrefix = todayISO.slice(0, 7);
  const yearPrefix = todayISO.slice(0, 4);

  const txInCurrency = transactions.filter((t) => t.currency === currency);
  const txIncome = sumMinorUnits(
    txInCurrency.filter((t) => t.type === 'income').map((t) => t.amountMinor)
  );
  const totalExpensesMinor = sumMinorUnits(
    txInCurrency.filter((t) => t.type === 'expense').map((t) => t.amountMinor)
  );
  const todayExpenses = txInCurrency.filter(
    (t) => t.type === 'expense' && t.date === todayISO
  );
  const todaySpendingMinor = sumMinorUnits(todayExpenses.map((t) => t.amountMinor));

  const allowancesInCurrency = allowanceRecords.filter((r) => r.currency === currency);
  const receivedAllowances = allowancesInCurrency.filter(
    (r) => r.status === 'received' && r.receivedAmountMinor !== null && r.receivedDate !== null
  );
  const allowanceIncomeMinor = sumMinorUnits(
    receivedAllowances.map((r) => r.receivedAmountMinor as number)
  );
  const monthlyAllowanceReceivedMinor = sumMinorUnits(
    receivedAllowances
      .filter((r) => (r.receivedDate as string).startsWith(monthPrefix))
      .map((r) => r.receivedAmountMinor as number)
  );
  const yearlyAllowanceReceivedMinor = sumMinorUnits(
    receivedAllowances
      .filter((r) => (r.receivedDate as string).startsWith(yearPrefix))
      .map((r) => r.receivedAmountMinor as number)
  );

  const expectedAllowances = allowancesInCurrency.filter((r) => r.status === 'expected');
  const pendingExpectedAllowanceMinor = sumMinorUnits(
    expectedAllowances.map((r) => r.expectedAmountMinor)
  );

  const totalIncomeMinor = addMinorUnits(txIncome, allowanceIncomeMinor);
  const availableBalanceMinor = subtractMinorUnits(totalIncomeMinor, totalExpensesMinor);

  const totalBudgetTargetMinor = sumMinorUnits(
    budgets.filter((b) => b.currency === currency).map((b) => b.monthlyLimitMinor)
  );

  return {
    currency,
    transactionIncomeMinor: txIncome,
    allowanceIncomeMinor,
    totalIncomeMinor,
    totalExpensesMinor,
    availableBalanceMinor,
    todaySpendingMinor,
    todayExpenseCount: todayExpenses.length,
    totalBudgetTargetMinor,
    monthlyAllowanceReceivedMinor,
    yearlyAllowanceReceivedMinor,
    pendingExpectedAllowanceMinor,
    pendingExpectedAllowanceCount: expectedAllowances.length,
  };
}

export function computeAllCurrencySummaries(
  transactions: readonly TransactionItem[],
  allowanceRecords: readonly AllowanceRecord[],
  budgets: readonly BudgetCategoryLimit[],
  todayISO: string
): Record<CurrencyCode, CurrencyFinanceSummary> {
  return {
    USD: computeCurrencySummary('USD', transactions, allowanceRecords, budgets, todayISO),
    KHR: computeCurrencySummary('KHR', transactions, allowanceRecords, budgets, todayISO),
  };
}

/**
 * Read-only presentation combining original financial transactions with received allowances.
 * Never mutates state or creates duplicate transaction records.
 */
export function buildUnifiedFinancialLedger(
  transactions: readonly TransactionItem[],
  allowanceRecords: readonly AllowanceRecord[]
): UnifiedLedgerEntry[] {
  const txEntries: UnifiedLedgerEntry[] = transactions.map((tx) => ({
    id: `ledger-tx-${tx.id}`,
    originKind: 'transaction',
    originId: tx.id,
    title: tx.title,
    type: tx.type,
    categoryLabel: tx.category,
    accountLabel: tx.account,
    date: tx.date,
    amountMinor: tx.amountMinor,
    currency: tx.currency,
  }));

  const allowanceEntries: UnifiedLedgerEntry[] = allowanceRecords
    .filter(
      (rec) =>
        rec.status === 'received' &&
        rec.receivedAmountMinor !== null &&
        rec.receivedAmountMinor > 0 &&
        rec.receivedDate !== null
    )
    .map((rec) => ({
      id: `ledger-alw-${rec.id}`,
      originKind: 'allowance',
      originId: rec.id,
      title: rec.sourceNameSnapshot,
      type: 'income',
      categoryLabel: 'Allowance',
      accountLabel: rec.isManual ? 'Manual Allowance' : 'Scheduled Allowance',
      date: rec.receivedDate as string,
      amountMinor: rec.receivedAmountMinor as number,
      currency: rec.currency,
      isManualAllowance: rec.isManual,
    }));

  return [...txEntries, ...allowanceEntries].sort((a, b) => {
    const cmp = b.date.localeCompare(a.date);
    if (cmp !== 0) return cmp;
    return a.id.localeCompare(b.id);
  });
}

export function computeCategorySpendingByCurrency(
  currency: CurrencyCode,
  categories: readonly ExpenseCategory[],
  transactions: readonly TransactionItem[],
  budgets: readonly BudgetCategoryLimit[]
): Array<{
  category: ExpenseCategory;
  spentMinor: number;
  limitMinor: number;
  pct: number;
}> {
  const spentMap = new Map<ExpenseCategory, number[]>();
  categories.forEach((c) => spentMap.set(c, []));

  for (const tx of transactions) {
    if (tx.currency === currency && tx.type === 'expense' && tx.category !== 'Income') {
      const bucket = spentMap.get(tx.category);
      if (bucket) bucket.push(tx.amountMinor);
    }
  }

  return categories
    .map((cat) => {
      const spentMinor = sumMinorUnits(spentMap.get(cat) ?? []);
      const budgetObj = budgets.find((b) => b.category === cat && b.currency === currency);
      const limitMinor = budgetObj?.monthlyLimitMinor ?? 0;
      const pct =
        limitMinor > 0
          ? Number((BigInt(spentMinor) * 100n) / BigInt(limitMinor))
          : 0;
      return {
        category: cat,
        spentMinor,
        limitMinor,
        pct,
      };
    })
    .sort((a, b) => b.spentMinor - a.spentMinor);
}
