import React, { useMemo, useState } from 'react';
import { ArrowUpRight, Plus, Search, Trash2, Wallet } from 'lucide-react';
import { useLifeOS } from '../context/LifeOSContext';
import { PageHeader } from '../components/ui/PageHeader';
import { SectionHeader } from '../components/ui/SectionHeader';
import { Surface } from '../components/ui/Surface';
import { Button } from '../components/ui/Button';
import { SegmentedControl } from '../components/ui/SegmentedControl';
import { ProgressBar } from '../components/ui/ProgressBar';
import { Modal } from '../components/ui/Modal';
import { EmptyState } from '../components/ui/EmptyState';
import { FieldLabel, Input, Select } from '../components/ui/FormControls';
import { AllowanceTrackerSection } from '../components/finance/AllowanceTrackerSection';
import { formatCompactCurrency, formatCurrency, formatShortDate } from '../utils/format';
import { getRelativeDateISO, toLocalDateISO } from '../services/seedData';
import {
  buildUnifiedFinancialLedger,
  computeAllCurrencySummaries,
  computeCategorySpendingByCurrency,
} from '../utils/financeSummary';
import {
  minorToInputString,
  parseMoneyInputToMinor,
  sumMinorUnits,
} from '../utils/money';
import { CurrencyCode, ExpenseCategory, TransactionType } from '../types/lifeos';

const EXPENSE_CATEGORIES: ExpenseCategory[] = [
  'Housing',
  'Food & Dining',
  'Transport',
  'Software & Tools',
  'Books & Study',
  'Health',
  'Other',
];

export function FinancePage() {
  const { state, addTransaction, deleteTransaction, updateBudgetLimit, notify } = useLifeOS();
  const today = toLocalDateISO(new Date());

  const [activeTab, setActiveTab] = useState<'ledger' | 'allowance'>('ledger');
  const [analyticsCurrency, setAnalyticsCurrency] = useState<CurrencyCode>('USD');
  const [filterType, setFilterType] = useState<'all' | 'expense' | 'income' | 'allowance'>('all');
  const [ledgerCurrencyFilter, setLedgerCurrencyFilter] = useState<'all' | CurrencyCode>('all');
  const [search, setSearch] = useState('');

  const [txModalOpen, setTxModalOpen] = useState(false);
  const [budgetModalOpen, setBudgetModalOpen] = useState(false);

  // Add Transaction form (USD default)
  const [title, setTitle] = useState('');
  const [txCurrency, setTxCurrency] = useState<CurrencyCode>('USD');
  const [amount, setAmount] = useState('');
  const [type, setType] = useState<TransactionType>('expense');
  const [category, setCategory] = useState<ExpenseCategory>('Food & Dining');
  const [date, setDate] = useState(today);
  const [account, setAccount] = useState('ABA Card');
  const [txError, setTxError] = useState<string | null>(null);

  // Budgets Modal
  const [budgetCurrency, setBudgetCurrency] = useState<CurrencyCode>('USD');
  const [budgetDrafts, setBudgetDrafts] = useState<Record<string, string>>({});
  const [budgetError, setBudgetError] = useState<string | null>(null);

  const summaries = useMemo(
    () =>
      computeAllCurrencySummaries(
        state.transactions,
        state.allowanceRecords,
        state.budgets,
        today
      ),
    [state.transactions, state.allowanceRecords, state.budgets, today]
  );

  const pendingAllowanceCount = useMemo(
    () => state.allowanceRecords.filter((r) => r.status === 'expected').length,
    [state.allowanceRecords]
  );

  const activeSummary = summaries[analyticsCurrency];

  const dailySeries = useMemo(() => {
    const days = [-6, -5, -4, -3, -2, -1, 0].map((offset) => {
      const iso = getRelativeDateISO(offset);
      const d = new Date(`${iso}T00:00:00`);
      const label =
        offset === 0 ? 'Today' : d.toLocaleDateString('en-US', { weekday: 'short' });
      const spentMinor = sumMinorUnits(
        state.transactions
          .filter(
            (t) =>
              t.currency === analyticsCurrency &&
              t.type === 'expense' &&
              t.date === iso &&
              t.category !== 'Housing'
          )
          .map((t) => t.amountMinor)
      );
      return { iso, label, spentMinor };
    });
    const maxMinor = Math.max(1, ...days.map((d) => d.spentMinor));
    const weeklyTotalMinor = sumMinorUnits(days.map((d) => d.spentMinor));
    return { days, maxMinor, weeklyTotalMinor };
  }, [state.transactions, analyticsCurrency]);

  const categoryBreakdown = useMemo(
    () =>
      computeCategorySpendingByCurrency(
        analyticsCurrency,
        EXPENSE_CATEGORIES,
        state.transactions,
        state.budgets
      ),
    [analyticsCurrency, state.transactions, state.budgets]
  );

  const unifiedLedger = useMemo(
    () => buildUnifiedFinancialLedger(state.transactions, state.allowanceRecords),
    [state.transactions, state.allowanceRecords]
  );

  const filteredLedger = useMemo(() => {
    const q = search.trim().toLowerCase();
    return unifiedLedger.filter((entry) => {
      if (filterType === 'expense' && entry.type !== 'expense') return false;
      if (filterType === 'income' && entry.type !== 'income') return false;
      if (filterType === 'allowance' && entry.originKind !== 'allowance') return false;
      if (ledgerCurrencyFilter !== 'all' && entry.currency !== ledgerCurrencyFilter) return false;
      if (
        q &&
        !entry.title.toLowerCase().includes(q) &&
        !entry.categoryLabel.toLowerCase().includes(q) &&
        !entry.accountLabel.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [unifiedLedger, filterType, ledgerCurrencyFilter, search]);

  const handleOpenTxModal = () => {
    setTitle('');
    setTxCurrency('USD');
    setAmount('');
    setType('expense');
    setCategory('Food & Dining');
    setDate(today);
    setAccount('ABA Card');
    setTxError(null);
    setTxModalOpen(true);
  };

  const handleAddTransaction = (e: React.FormEvent) => {
    e.preventDefault();
    setTxError(null);
    if (!title.trim()) {
      setTxError('Enter a description.');
      return;
    }
    const parsed = parseMoneyInputToMinor(amount, txCurrency);
    if (!parsed.ok) {
      setTxError(parsed.error);
      return;
    }

    addTransaction({
      title: title.trim(),
      amountMinor: parsed.minor,
      currency: txCurrency,
      type,
      category: type === 'income' ? 'Income' : category,
      date: date || today,
      account: account.trim() || (txCurrency === 'KHR' ? 'Cash KHR' : 'ABA Bank USD'),
    });

    setTitle('');
    setAmount('');
    setTxError(null);
    setTxModalOpen(false);
  };

  const populateBudgetDrafts = (curr: CurrencyCode) => {
    const next: Record<string, string> = {};
    EXPENSE_CATEGORIES.forEach((cat) => {
      const existing = state.budgets.find((b) => b.category === cat && b.currency === curr);
      next[cat] = existing ? minorToInputString(existing.monthlyLimitMinor, curr) : '0';
    });
    setBudgetDrafts(next);
  };

  const openBudgetModal = () => {
    setBudgetCurrency(analyticsCurrency);
    populateBudgetDrafts(analyticsCurrency);
    setBudgetError(null);
    setBudgetModalOpen(true);
  };

  const handleSwitchBudgetCurrency = (nextCurr: CurrencyCode) => {
    setBudgetCurrency(nextCurr);
    populateBudgetDrafts(nextCurr);
    setBudgetError(null);
  };

  const handleSaveBudgets = (e: React.FormEvent) => {
    e.preventDefault();
    setBudgetError(null);
    const parsedEntries: Array<{ category: ExpenseCategory; limitMinor: number }> = [];

    for (const cat of EXPENSE_CATEGORIES) {
      const raw = budgetDrafts[cat] ?? '0';
      const res = parseMoneyInputToMinor(raw.trim() || '0', budgetCurrency, { allowZero: true });
      if (!res.ok) {
        setBudgetError(`${cat}: ${res.error}`);
        return;
      }
      parsedEntries.push({ category: cat, limitMinor: res.minor });
    }

    parsedEntries.forEach(({ category: cat, limitMinor }) => {
      updateBudgetLimit(cat, budgetCurrency, limitMinor);
    });
    setBudgetModalOpen(false);
    notify(`${budgetCurrency} budgets saved`, 'success');
  };

  return (
    <div className="space-y-8">
      <PageHeader
        title="Finance"
        actions={
          <>
            <Button variant="secondary" size="sm" onClick={openBudgetModal}>
              Budgets
            </Button>
            <Button size="sm" onClick={handleOpenTxModal}>
              <Plus className="w-3.5 h-3.5" />
              <span>Add Transaction</span>
            </Button>
          </>
        }
      />

      {/* Separate USD & KHR Financial Summary Strip */}
      <Surface padding="none">
        <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-[var(--border-subtle)]">
          {(['USD', 'KHR'] as const).map((curr) => {
            const s = summaries[curr];
            return (
              <div key={curr} className="p-5 space-y-4">
                <div className="flex items-baseline justify-between gap-4">
                  <div>
                    <div className="text-[12px] text-[var(--text-secondary)]">
                      {curr === 'USD' ? 'US Dollar Balance (USD)' : 'Cambodian Riel Balance (KHR)'}
                    </div>
                    <div className="mt-1 text-2xl font-display font-medium font-mono tabular-nums text-[var(--text-primary)]">
                      {formatCurrency(s.availableBalanceMinor, curr)}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-[12px] text-[var(--text-secondary)]">Today</div>
                    <div className="mt-1 text-[14px] font-mono tabular-nums text-[var(--text-primary)]">
                      {formatCurrency(s.todaySpendingMinor, curr)}
                    </div>
                  </div>
                </div>

                <div className="pt-3 border-t border-[var(--border-subtle)] grid grid-cols-2 gap-4 text-[12px]">
                  <div>
                    <span className="text-[var(--text-secondary)]">Total Income</span>
                    <div className="mt-0.5 font-mono tabular-nums text-[14px] text-emerald-600 dark:text-emerald-400">
                      +{formatCurrency(s.totalIncomeMinor, curr)}
                    </div>
                    {s.allowanceIncomeMinor > 0 && (
                      <div className="mt-0.5 text-[11px] font-mono tabular-nums text-[var(--text-secondary)]">
                        Includes {formatCurrency(s.allowanceIncomeMinor, curr)} allowance
                      </div>
                    )}
                  </div>
                  <div>
                    <span className="text-[12px] text-[var(--text-secondary)]">Expenses</span>
                    <div className="mt-0.5 font-mono tabular-nums text-[14px] text-[var(--text-primary)]">
                      -{formatCurrency(s.totalExpensesMinor, curr)}
                    </div>
                    {s.totalBudgetTargetMinor > 0 && (
                      <div className="mt-0.5 text-[11px] font-mono tabular-nums text-[var(--text-secondary)]">
                        Budget {formatCompactCurrency(s.totalBudgetTargetMinor, curr)}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </Surface>

      {/* Finance Sub-View Switcher */}
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <SegmentedControl
          value={activeTab}
          onChange={setActiveTab}
          options={[
            { value: 'ledger', label: 'Ledger & Budgets', count: unifiedLedger.length },
            {
              value: 'allowance',
              label: 'Allowance Tracker',
              count: pendingAllowanceCount > 0 ? pendingAllowanceCount : undefined,
            },
          ]}
        />

        {activeTab === 'ledger' && (
          <SegmentedControl
            value={analyticsCurrency}
            onChange={setAnalyticsCurrency}
            options={[
              { value: 'USD', label: 'USD View' },
              { value: 'KHR', label: 'KHR View' },
            ]}
          />
        )}
      </div>

      {activeTab === 'allowance' ? (
        <AllowanceTrackerSection summaries={summaries} />
      ) : (
        <>
          {/* Daily Spending Chart + Expense Categories (Strict Single-Currency Analytics) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <Surface className="lg:col-span-5 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-[16px] font-display font-medium text-[var(--text-primary)]">
                    Daily Spending · {analyticsCurrency}
                  </h2>
                  <span className="text-[12px] text-[var(--text-secondary)]">7 days</span>
                </div>

                <div className="mt-6 h-44 flex items-end justify-between gap-2.5">
                  {dailySeries.days.map((day) => {
                    const heightPct =
                      day.spentMinor > 0
                        ? Math.max(
                            8,
                            Number((BigInt(day.spentMinor) * 100n) / BigInt(dailySeries.maxMinor))
                          )
                        : 4;
                    const isToday = day.iso === today;
                    return (
                      <div
                        key={day.iso}
                        className="flex-1 flex flex-col items-center gap-2 h-full justify-end"
                      >
                        <div className="text-[11px] font-mono tabular-nums text-[var(--text-secondary)] truncate max-w-full">
                          {day.spentMinor > 0
                            ? formatCompactCurrency(day.spentMinor, analyticsCurrency)
                            : '—'}
                        </div>
                        <div className="w-full max-w-[32px] flex-1 flex items-end">
                          <div
                            className={`w-full rounded-t-[6px] transition-all duration-300 ${
                              day.spentMinor === 0
                                ? 'bg-black/[0.05] dark:bg-white/[0.06]'
                                : isToday
                                  ? 'bg-[var(--accent)]'
                                  : 'bg-black/20 dark:bg-white/25'
                            }`}
                            style={{ height: `${heightPct}%` }}
                            title={`${day.label}: ${formatCurrency(day.spentMinor, analyticsCurrency)}`}
                          />
                        </div>
                        <span
                          className={`text-[11px] whitespace-nowrap ${
                            isToday
                              ? 'font-medium text-[var(--accent)]'
                              : 'text-[var(--text-secondary)]'
                          }`}
                        >
                          {day.label}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="mt-6 pt-4 border-t border-[var(--border-subtle)] flex items-center justify-between text-[12px] text-[var(--text-secondary)]">
                <span>Weekly total ({analyticsCurrency})</span>
                <span className="font-mono tabular-nums font-medium text-[var(--text-primary)]">
                  {formatCurrency(dailySeries.weeklyTotalMinor, analyticsCurrency)}
                </span>
              </div>
            </Surface>

            <section className="lg:col-span-7">
              <SectionHeader
                title={`Expense Categories · ${analyticsCurrency}`}
                rightText={`${formatCompactCurrency(activeSummary.totalExpensesMinor, analyticsCurrency)} / ${formatCompactCurrency(activeSummary.totalBudgetTargetMinor, analyticsCurrency)}`}
              />

              <div className="divide-y divide-[var(--border-subtle)]">
                {categoryBreakdown.map((row) => {
                  const tone =
                    row.pct >= 100 ? 'danger' : row.pct >= 80 ? 'warning' : 'default';
                  return (
                    <div key={row.category} className="py-3.5 space-y-2">
                      <div className="flex items-center justify-between gap-4 text-[14px]">
                        <span className="font-normal text-[var(--text-primary)]">
                          {row.category}
                        </span>
                        <div className="font-mono text-[12px] tabular-nums text-[var(--text-secondary)]">
                          <span className="text-[var(--text-primary)]">
                            {formatCurrency(row.spentMinor, analyticsCurrency)}
                          </span>
                          <span className="mx-1 opacity-50">/</span>
                          <span>{formatCompactCurrency(row.limitMinor, analyticsCurrency)}</span>
                        </div>
                      </div>
                      <ProgressBar value={row.pct} tone={tone} />
                    </div>
                  );
                })}
              </div>
            </section>
          </div>

          {/* Read-Only Combined Financial Ledger */}
          <section className="space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="flex items-center gap-3 flex-wrap">
                <h2 className="text-[16px] font-display font-medium text-[var(--text-primary)]">
                  Financial Ledger
                </h2>
                <SegmentedControl
                  value={filterType}
                  onChange={setFilterType}
                  options={[
                    { value: 'all', label: 'All', count: unifiedLedger.length },
                    {
                      value: 'expense',
                      label: 'Expenses',
                      count: unifiedLedger.filter((t) => t.type === 'expense').length,
                    },
                    {
                      value: 'income',
                      label: 'Income',
                      count: unifiedLedger.filter((t) => t.type === 'income').length,
                    },
                    {
                      value: 'allowance',
                      label: 'Allowances',
                      count: unifiedLedger.filter((t) => t.originKind === 'allowance').length,
                    },
                  ]}
                />
                <SegmentedControl
                  value={ledgerCurrencyFilter}
                  onChange={setLedgerCurrencyFilter}
                  options={[
                    { value: 'all', label: 'All' },
                    { value: 'USD', label: 'USD' },
                    { value: 'KHR', label: 'KHR' },
                  ]}
                />
              </div>

              <div className="relative w-full lg:w-60">
                <Search className="w-3.5 h-3.5 text-[var(--text-secondary)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search..."
                  className="w-full pl-8 pr-3 py-1.5 text-[12px] rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/35"
                />
              </div>
            </div>

            <Surface padding="none">
              {filteredLedger.length === 0 ? (
                <EmptyState
                  icon={Wallet}
                  title="No ledger entries"
                  actionLabel="Add Transaction"
                  onAction={handleOpenTxModal}
                />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[var(--border-subtle)] text-[12px] font-medium text-[var(--text-secondary)]">
                        <th className="py-2.5 px-5 font-medium">Description</th>
                        <th className="py-2.5 px-4 font-medium">Category</th>
                        <th className="py-2.5 px-4 font-medium">Account</th>
                        <th className="py-2.5 px-4 font-medium">Date</th>
                        <th className="py-2.5 px-5 text-right font-medium">Amount</th>
                        <th className="py-2.5 pr-4 w-10">
                          <span className="sr-only">Actions</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-subtle)] text-[14px]">
                      {filteredLedger.map((entry) => (
                        <tr
                          key={entry.id}
                          className="hover:bg-[var(--bg-hover)] transition-colors"
                        >
                          <td className="py-3 px-5 font-normal text-[var(--text-primary)]">
                            {entry.title}
                          </td>
                          <td className="py-3 px-4 text-[12px] text-[var(--text-secondary)]">
                            {entry.categoryLabel} · {entry.currency}
                          </td>
                          <td className="py-3 px-4 text-[12px] text-[var(--text-secondary)]">
                            {entry.accountLabel}
                          </td>
                          <td className="py-3 px-4 text-[12px] font-mono tabular-nums text-[var(--text-secondary)] whitespace-nowrap">
                            {formatShortDate(entry.date)}
                          </td>
                          <td
                            className={`py-3 px-5 text-right font-mono tabular-nums whitespace-nowrap ${
                              entry.type === 'income'
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-[var(--text-primary)]'
                            }`}
                          >
                            {entry.type === 'income' ? '+' : '-'}
                            {formatCurrency(entry.amountMinor, entry.currency)}
                          </td>
                          <td className="py-3 pr-4 text-right">
                            {entry.originKind === 'transaction' ? (
                              <button
                                type="button"
                                onClick={() => deleteTransaction(entry.originId)}
                                aria-label={`Delete ${entry.title}`}
                                className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-red-600 dark:hover:text-red-400 hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setActiveTab('allowance')}
                                aria-label={`View ${entry.title} in Allowance Tracker`}
                                title="Managed in Allowance Tracker"
                                className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-[var(--accent)] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
                              >
                                <ArrowUpRight className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Surface>
          </section>
        </>
      )}

      {/* Add Transaction Modal */}
      <Modal
        open={txModalOpen}
        onClose={() => setTxModalOpen(false)}
        title="Add Transaction"
      >
        <form onSubmit={handleAddTransaction} className="space-y-4">
          <div>
            <FieldLabel>Description</FieldLabel>
            <Input
              type="text"
              required
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Merchant or source"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <FieldLabel>Currency</FieldLabel>
              <Select
                value={txCurrency}
                onChange={(e) => {
                  const nextCurr = e.target.value as CurrencyCode;
                  setTxCurrency(nextCurr);
                  setTxError(null);
                  if (nextCurr === 'KHR' && account === 'ABA Card') {
                    setAccount('ABA KHQR');
                  } else if (nextCurr === 'USD' && account === 'ABA KHQR') {
                    setAccount('ABA Card');
                  }
                }}
              >
                <option value="USD">USD ($)</option>
                <option value="KHR">KHR (៛)</option>
              </Select>
            </div>

            <div>
              <FieldLabel>Amount</FieldLabel>
              <Input
                type="text"
                inputMode={txCurrency === 'KHR' ? 'numeric' : 'decimal'}
                required
                value={amount}
                onChange={(e) => {
                  setAmount(e.target.value);
                  setTxError(null);
                }}
                placeholder={txCurrency === 'KHR' ? '15000' : '0.00'}
                className="font-mono tabular-nums"
              />
            </div>

            <div>
              <FieldLabel>Type</FieldLabel>
              <Select
                value={type}
                onChange={(e) => setType(e.target.value as TransactionType)}
              >
                <option value="expense">Expense</option>
                <option value="income">Income</option>
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {type === 'expense' && (
              <div>
                <FieldLabel>Category</FieldLabel>
                <Select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as ExpenseCategory)}
                >
                  {EXPENSE_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </Select>
              </div>
            )}

            <div>
              <FieldLabel>Date</FieldLabel>
              <Input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            </div>

            <div>
              <FieldLabel>Account</FieldLabel>
              <Input
                type="text"
                value={account}
                onChange={(e) => setAccount(e.target.value)}
              />
            </div>
          </div>

          {txError && (
            <p className="text-[12px] text-red-600 dark:text-red-400">{txError}</p>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" size="sm" onClick={() => setTxModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" size="sm">
              Save
            </Button>
          </div>
        </form>
      </Modal>

      {/* Edit Monthly Budgets Modal */}
      <Modal
        open={budgetModalOpen}
        onClose={() => setBudgetModalOpen(false)}
        title="Monthly Budgets"
      >
        <form onSubmit={handleSaveBudgets} className="space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-[12px] text-[var(--text-secondary)]">Budget Currency</span>
            <SegmentedControl
              value={budgetCurrency}
              onChange={handleSwitchBudgetCurrency}
              options={[
                { value: 'USD', label: 'USD ($)' },
                { value: 'KHR', label: 'KHR (៛)' },
              ]}
            />
          </div>

          <div className="space-y-3">
            {EXPENSE_CATEGORIES.map((cat) => (
              <div key={cat} className="flex items-center justify-between gap-4">
                <label className="text-[14px] text-[var(--text-primary)]">{cat}</label>
                <Input
                  type="text"
                  inputMode={budgetCurrency === 'KHR' ? 'numeric' : 'decimal'}
                  value={budgetDrafts[cat] ?? '0'}
                  onChange={(e) => {
                    setBudgetDrafts((prev) => ({ ...prev, [cat]: e.target.value }));
                    setBudgetError(null);
                  }}
                  className="!w-36 font-mono tabular-nums text-right"
                />
              </div>
            ))}
          </div>

          {budgetError && (
            <p className="text-[12px] text-red-600 dark:text-red-400">{budgetError}</p>
          )}

          <div className="flex justify-end gap-2 pt-3">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setBudgetModalOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" size="sm">
              Save
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
