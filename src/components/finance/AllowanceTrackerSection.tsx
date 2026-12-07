import React, { useMemo, useState } from 'react';
import { CalendarCheck2, Check, Pause, Pencil, Play, Plus, SkipForward, Trash2 } from 'lucide-react';
import { useLifeOS } from '../../context/LifeOSContext';
import { Surface } from '../ui/Surface';
import { SectionHeader } from '../ui/SectionHeader';
import { Button } from '../ui/Button';
import { SegmentedControl } from '../ui/SegmentedControl';
import { Modal } from '../ui/Modal';
import { EmptyState } from '../ui/EmptyState';
import { FieldLabel, Input, Select } from '../ui/FormControls';
import { formatCurrency, formatShortDate } from '../../utils/format';
import { formatFrequencyLabel, parseISODateTuple } from '../../utils/allowanceSchedule';
import { minorToInputString, parseMoneyInputToMinor } from '../../utils/money';
import type { CurrencyFinanceSummary } from '../../utils/financeSummary';
import { toLocalDateISO } from '../../services/seedData';
import type {
  AllowanceFrequency,
  AllowanceRecord,
  AllowanceSource,
  CurrencyCode,
} from '../../types/lifeos';

interface AllowanceTrackerSectionProps {
  summaries: Record<CurrencyCode, CurrencyFinanceSummary>;
}

export function AllowanceTrackerSection({ summaries }: AllowanceTrackerSectionProps) {
  const {
    state,
    addAllowanceSource,
    updateAllowanceSource,
    pauseAllowanceSource,
    resumeAllowanceSource,
    deleteAllowanceSource,
    markAllowanceRecordReceived,
    markAllowanceRecordSkipped,
    addManualAllowanceRecord,
    deleteAllowanceRecord,
  } = useLifeOS();

  const today = toLocalDateISO(new Date());

  const [recordTab, setRecordTab] = useState<'expected' | 'history' | 'all'>('expected');
  const [currencyFilter, setCurrencyFilter] = useState<'all' | CurrencyCode>('all');

  // Create / Edit Source Modal
  const [sourceModalOpen, setSourceModalOpen] = useState(false);
  const [editingSource, setEditingSource] = useState<AllowanceSource | null>(null);
  const [srcName, setSrcName] = useState('');
  const [srcCurrency, setSrcCurrency] = useState<CurrencyCode>('USD');
  const [srcAmount, setSrcAmount] = useState('');
  const [srcFrequency, setSrcFrequency] = useState<AllowanceFrequency>('monthly');
  const [srcStartDate, setSrcStartDate] = useState(today);
  const [srcEndDate, setSrcEndDate] = useState('');
  const [srcNotes, setSrcNotes] = useState('');
  const [srcError, setSrcError] = useState<string | null>(null);

  // Resume Source Modal (requires explicit restart date, no backfill)
  const [resumingSource, setResumingSource] = useState<AllowanceSource | null>(null);
  const [restartDate, setRestartDate] = useState(today);
  const [resumeError, setResumeError] = useState<string | null>(null);

  // Mark Received Modal
  const [receivingRecord, setReceivingRecord] = useState<AllowanceRecord | null>(null);
  const [receiveAmount, setReceiveAmount] = useState('');
  const [receiveDate, setReceiveDate] = useState(today);
  const [receiveNotes, setReceiveNotes] = useState('');
  const [receiveError, setReceiveError] = useState<string | null>(null);

  // Manual Allowance Modal
  const [manualModalOpen, setManualModalOpen] = useState(false);
  const [manualTitle, setManualTitle] = useState('');
  const [manualCurrency, setManualCurrency] = useState<CurrencyCode>('USD');
  const [manualAmount, setManualAmount] = useState('');
  const [manualStatus, setManualStatus] = useState<'received' | 'expected'>('received');
  const [manualDate, setManualDate] = useState(today);
  const [manualNotes, setManualNotes] = useState('');
  const [manualError, setManualError] = useState<string | null>(null);

  const expectedCount = useMemo(
    () => state.allowanceRecords.filter((r) => r.status === 'expected').length,
    [state.allowanceRecords]
  );

  const historyCount = useMemo(
    () => state.allowanceRecords.filter((r) => r.status !== 'expected').length,
    [state.allowanceRecords]
  );

  const filteredRecords = useMemo(() => {
    return [...state.allowanceRecords]
      .filter((r) => {
        if (recordTab === 'expected' && r.status !== 'expected') return false;
        if (recordTab === 'history' && r.status === 'expected') return false;
        if (currencyFilter !== 'all' && r.currency !== currencyFilter) return false;
        return true;
      })
      .sort((a, b) => {
        const dateA = a.receivedDate ?? a.scheduledDate;
        const dateB = b.receivedDate ?? b.scheduledDate;
        return dateB.localeCompare(dateA);
      });
  }, [state.allowanceRecords, recordTab, currencyFilter]);

  const openNewSourceModal = () => {
    setEditingSource(null);
    setSrcName('');
    setSrcCurrency('USD');
    setSrcAmount('');
    setSrcFrequency('monthly');
    setSrcStartDate(today);
    setSrcEndDate('');
    setSrcNotes('');
    setSrcError(null);
    setSourceModalOpen(true);
  };

  const openEditSourceModal = (source: AllowanceSource) => {
    setEditingSource(source);
    setSrcName(source.name);
    setSrcCurrency(source.currency);
    setSrcAmount(minorToInputString(source.amountMinor, source.currency));
    setSrcFrequency(source.frequency);
    setSrcStartDate(source.startDate);
    setSrcEndDate(source.endDate ?? '');
    setSrcNotes(source.notes ?? '');
    setSrcError(null);
    setSourceModalOpen(true);
  };

  const handleSaveSource = (e: React.FormEvent) => {
    e.preventDefault();
    setSrcError(null);
    if (!srcName.trim()) {
      setSrcError('Enter an allowance source name.');
      return;
    }
    const parsedAmount = parseMoneyInputToMinor(srcAmount, srcCurrency);
    if (!parsedAmount.ok) {
      setSrcError(parsedAmount.error);
      return;
    }
    if (!parseISODateTuple(srcStartDate)) {
      setSrcError('Select a valid start date.');
      return;
    }
    if (srcEndDate && (!parseISODateTuple(srcEndDate) || srcEndDate < srcStartDate)) {
      setSrcError('End date must be on or after the start date.');
      return;
    }

    if (editingSource) {
      updateAllowanceSource(editingSource.id, {
        name: srcName.trim(),
        currency: srcCurrency,
        amountMinor: parsedAmount.minor,
        frequency: srcFrequency,
        startDate: srcStartDate,
        endDate: srcEndDate || undefined,
        notes: srcNotes.trim() || undefined,
      });
    } else {
      addAllowanceSource({
        name: srcName.trim(),
        currency: srcCurrency,
        amountMinor: parsedAmount.minor,
        frequency: srcFrequency,
        startDate: srcStartDate,
        endDate: srcEndDate || undefined,
        notes: srcNotes.trim() || undefined,
      });
    }
    setSourceModalOpen(false);
  };

  const openResumeModal = (source: AllowanceSource) => {
    setResumingSource(source);
    const defaultDate = today >= source.startDate ? today : source.startDate;
    setRestartDate(defaultDate);
    setResumeError(null);
  };

  const handleConfirmResume = (e: React.FormEvent) => {
    e.preventDefault();
    if (!resumingSource) return;
    if (!parseISODateTuple(restartDate)) {
      setResumeError('Select a valid restart date.');
      return;
    }
    if (restartDate < resumingSource.startDate) {
      setResumeError('Restart date cannot be earlier than the source start date.');
      return;
    }
    resumeAllowanceSource(resumingSource.id, restartDate);
    setResumingSource(null);
  };

  const openReceiveModal = (rec: AllowanceRecord) => {
    setReceivingRecord(rec);
    setReceiveAmount(minorToInputString(rec.expectedAmountMinor, rec.currency));
    setReceiveDate(today);
    setReceiveNotes(rec.notes ?? '');
    setReceiveError(null);
  };

  const handleConfirmReceive = (e: React.FormEvent) => {
    e.preventDefault();
    if (!receivingRecord) return;
    const parsed = parseMoneyInputToMinor(receiveAmount, receivingRecord.currency);
    if (!parsed.ok) {
      setReceiveError(parsed.error);
      return;
    }
    if (!parseISODateTuple(receiveDate)) {
      setReceiveError('Select a valid received date.');
      return;
    }
    markAllowanceRecordReceived(receivingRecord.id, parsed.minor, receiveDate, receiveNotes);
    setReceivingRecord(null);
  };

  const openManualModal = () => {
    setManualTitle('');
    setManualCurrency('USD');
    setManualAmount('');
    setManualStatus('received');
    setManualDate(today);
    setManualNotes('');
    setManualError(null);
    setManualModalOpen(true);
  };

  const handleSaveManual = (e: React.FormEvent) => {
    e.preventDefault();
    setManualError(null);
    if (!manualTitle.trim()) {
      setManualError('Enter a description for this allowance.');
      return;
    }
    const parsed = parseMoneyInputToMinor(manualAmount, manualCurrency);
    if (!parsed.ok) {
      setManualError(parsed.error);
      return;
    }
    if (!parseISODateTuple(manualDate)) {
      setManualError('Select a valid date.');
      return;
    }
    addManualAllowanceRecord({
      title: manualTitle.trim(),
      currency: manualCurrency,
      amountMinor: parsed.minor,
      status: manualStatus,
      date: manualDate,
      notes: manualNotes.trim() || undefined,
    });
    setManualModalOpen(false);
  };

  return (
    <div className="space-y-8">
      {/* Separate USD & KHR Allowance Totals */}
      <Surface padding="none">
        <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-[var(--border-subtle)]">
          {(['USD', 'KHR'] as const).map((curr) => {
            const summary = summaries[curr];
            return (
              <div key={curr} className="p-5 space-y-4">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-[12px] font-medium text-[var(--text-secondary)]">
                    {curr === 'USD' ? 'USD Allowance' : 'KHR Allowance'}
                  </span>
                  <span className="text-[12px] font-mono tabular-nums text-[var(--text-secondary)]">
                    {summary.pendingExpectedAllowanceCount} pending
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-4">
                  <div>
                    <div className="text-[12px] text-[var(--text-secondary)]">This Month</div>
                    <div className="mt-1 text-[16px] font-display font-medium font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                      {formatCurrency(summary.monthlyAllowanceReceivedMinor, curr)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[12px] text-[var(--text-secondary)]">This Year</div>
                    <div className="mt-1 text-[16px] font-display font-medium font-mono tabular-nums text-[var(--text-primary)]">
                      {formatCurrency(summary.yearlyAllowanceReceivedMinor, curr)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[12px] text-[var(--text-secondary)]">Expected</div>
                    <div className="mt-1 text-[16px] font-display font-medium font-mono tabular-nums text-[var(--text-primary)]">
                      {formatCurrency(summary.pendingExpectedAllowanceMinor, curr)}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </Surface>

      {/* Allowance Sources */}
      <section className="space-y-3">
        <SectionHeader
          title="Allowance Sources"
          action={
            <div className="flex items-center gap-2">
              <Button variant="secondary" size="sm" onClick={openManualModal}>
                <Plus className="w-3.5 h-3.5" />
                <span>Log Manual</span>
              </Button>
              <Button size="sm" onClick={openNewSourceModal}>
                <Plus className="w-3.5 h-3.5" />
                <span>New Source</span>
              </Button>
            </div>
          }
        />

        <Surface padding="none">
          {state.allowanceSources.length === 0 ? (
            <EmptyState
              icon={CalendarCheck2}
              title="No allowance sources"
              actionLabel="New Source"
              onAction={openNewSourceModal}
            />
          ) : (
            <div className="divide-y divide-[var(--border-subtle)]">
              {state.allowanceSources.map((src) => {
                const isPaused = src.status === 'paused';
                return (
                  <div
                    key={src.id}
                    className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-baseline gap-2.5 flex-wrap">
                        <span className="text-[14px] font-normal text-[var(--text-primary)]">
                          {src.name}
                        </span>
                        <span className="text-[13px] font-mono tabular-nums font-medium text-[var(--text-primary)]">
                          {formatCurrency(src.amountMinor, src.currency)}
                        </span>
                      </div>
                      <div className="mt-0.5 text-[12px] text-[var(--text-secondary)] flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span>{src.currency}</span>
                        <span aria-hidden="true">·</span>
                        <span>{formatFrequencyLabel(src.frequency)}</span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {src.resumedFromDate
                            ? `Resumed ${formatShortDate(src.resumedFromDate)}`
                            : `Starts ${formatShortDate(src.startDate)}`}
                        </span>
                        {src.endDate && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>Ends {formatShortDate(src.endDate)}</span>
                          </>
                        )}
                        <span aria-hidden="true">·</span>
                        <span
                          className={
                            isPaused
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-emerald-600 dark:text-emerald-400'
                          }
                        >
                          {isPaused
                            ? `Paused${src.pausedAt ? ` · ${formatShortDate(src.pausedAt)}` : ''}`
                            : 'Active'}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {isPaused ? (
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => openResumeModal(src)}
                        >
                          <Play className="w-3.5 h-3.5" />
                          <span>Resume</span>
                        </Button>
                      ) : (
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => pauseAllowanceSource(src.id)}
                        >
                          <Pause className="w-3.5 h-3.5" />
                          <span>Pause</span>
                        </Button>
                      )}
                      <button
                        type="button"
                        onClick={() => openEditSourceModal(src)}
                        aria-label={`Edit ${src.name}`}
                        className="p-2 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteAllowanceSource(src.id)}
                        aria-label={`Delete ${src.name}`}
                        className="p-2 rounded-lg text-[var(--text-secondary)] hover:text-red-600 dark:hover:text-red-400 hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Surface>
      </section>

      {/* Expected & History Records */}
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3 flex-wrap">
            <h2 className="text-[16px] font-display font-medium text-[var(--text-primary)]">
              Occurrences
            </h2>
            <SegmentedControl
              value={recordTab}
              onChange={setRecordTab}
              options={[
                { value: 'expected', label: 'Expected', count: expectedCount },
                { value: 'history', label: 'History', count: historyCount },
                { value: 'all', label: 'All', count: state.allowanceRecords.length },
              ]}
            />
          </div>

          <SegmentedControl
            value={currencyFilter}
            onChange={setCurrencyFilter}
            options={[
              { value: 'all', label: 'All' },
              { value: 'USD', label: 'USD' },
              { value: 'KHR', label: 'KHR' },
            ]}
          />
        </div>

        <Surface padding="none">
          {filteredRecords.length === 0 ? (
            <EmptyState
              icon={CalendarCheck2}
              title={
                recordTab === 'expected' ? 'No pending allowances' : 'No allowance records'
              }
              actionLabel="Log Manual"
              onAction={openManualModal}
            />
          ) : (
            <div className="divide-y divide-[var(--border-subtle)]">
              {filteredRecords.map((rec) => {
                const isExpected = rec.status === 'expected';
                const isReceived = rec.status === 'received';
                const displayAmount = isReceived
                  ? (rec.receivedAmountMinor ?? rec.expectedAmountMinor)
                  : rec.expectedAmountMinor;
                const displayDate = isReceived
                  ? (rec.receivedDate ?? rec.scheduledDate)
                  : rec.scheduledDate;

                return (
                  <div
                    key={rec.id}
                    className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="text-[14px] font-normal text-[var(--text-primary)] truncate">
                        {rec.sourceNameSnapshot}
                      </div>
                      <div className="mt-0.5 text-[12px] text-[var(--text-secondary)] flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span className="font-mono tabular-nums">
                          {formatShortDate(displayDate)}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{rec.isManual ? 'Manual' : 'Scheduled'}</span>
                        <span aria-hidden="true">·</span>
                        <span
                          className={
                            isReceived
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : rec.status === 'skipped'
                                ? 'text-[var(--text-tertiary)]'
                                : 'text-amber-600 dark:text-amber-400'
                          }
                        >
                          {isReceived
                            ? 'Received'
                            : rec.status === 'skipped'
                              ? 'Skipped'
                              : 'Expected'}
                        </span>
                        {rec.sourceId === null && !rec.isManual && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>Archived source</span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                      <span
                        className={`font-mono text-[14px] tabular-nums whitespace-nowrap ${
                          isReceived
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : rec.status === 'skipped'
                              ? 'text-[var(--text-tertiary)] line-through'
                              : 'text-[var(--text-primary)]'
                        }`}
                      >
                        {isReceived ? '+' : ''}
                        {formatCurrency(displayAmount, rec.currency)}
                      </span>

                      {isExpected ? (
                        <div className="flex items-center gap-1.5">
                          <Button
                            size="sm"
                            onClick={() => openReceiveModal(rec)}
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>Receive</span>
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => markAllowanceRecordSkipped(rec.id)}
                          >
                            <SkipForward className="w-3.5 h-3.5" />
                            <span>Skip</span>
                          </Button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => deleteAllowanceRecord(rec.id)}
                          aria-label={`Delete record ${rec.sourceNameSnapshot}`}
                          className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-red-600 dark:hover:text-red-400 hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Surface>
      </section>

      {/* New / Edit Allowance Source Modal */}
      <Modal
        open={sourceModalOpen}
        onClose={() => setSourceModalOpen(false)}
        title={editingSource ? 'Edit Allowance Source' : 'New Allowance Source'}
      >
        <form onSubmit={handleSaveSource} className="space-y-4">
          <div>
            <FieldLabel>Source Name</FieldLabel>
            <Input
              type="text"
              required
              autoFocus
              value={srcName}
              onChange={(e) => setSrcName(e.target.value)}
              placeholder="e.g. Monthly Living Allowance"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <FieldLabel>Currency</FieldLabel>
              <Select
                value={srcCurrency}
                onChange={(e) => {
                  setSrcCurrency(e.target.value as CurrencyCode);
                  setSrcError(null);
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
                inputMode={srcCurrency === 'KHR' ? 'numeric' : 'decimal'}
                required
                value={srcAmount}
                onChange={(e) => {
                  setSrcAmount(e.target.value);
                  setSrcError(null);
                }}
                placeholder={srcCurrency === 'KHR' ? '60000' : '350.00'}
                className="font-mono tabular-nums"
              />
            </div>
            <div>
              <FieldLabel>Schedule</FieldLabel>
              <Select
                value={srcFrequency}
                onChange={(e) => setSrcFrequency(e.target.value as AllowanceFrequency)}
              >
                <option value="daily">Daily</option>
                <option value="weekly">Weekly</option>
                <option value="monthly">Monthly</option>
                <option value="one_time">One-time</option>
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <FieldLabel>Start Date</FieldLabel>
              <Input
                type="date"
                required
                value={srcStartDate}
                onChange={(e) => setSrcStartDate(e.target.value)}
              />
            </div>
            <div>
              <FieldLabel>End Date (Optional)</FieldLabel>
              <Input
                type="date"
                value={srcEndDate}
                onChange={(e) => setSrcEndDate(e.target.value)}
              />
            </div>
          </div>

          <div>
            <FieldLabel>Notes (Optional)</FieldLabel>
            <Input
              type="text"
              value={srcNotes}
              onChange={(e) => setSrcNotes(e.target.value)}
              placeholder="Optional note"
            />
          </div>

          {srcError && (
            <p className="text-[12px] text-red-600 dark:text-red-400">{srcError}</p>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setSourceModalOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" size="sm">
              Save
            </Button>
          </div>
        </form>
      </Modal>

      {/* Resume Source Modal */}
      <Modal
        open={Boolean(resumingSource)}
        onClose={() => setResumingSource(null)}
        title="Resume Allowance"
        subtitle={resumingSource?.name}
      >
        <form onSubmit={handleConfirmResume} className="space-y-4">
          <p className="text-[13px] text-[var(--text-secondary)]">
            Missed occurrences during the paused period will not be backfilled. Choose the date from which new occurrences should resume.
          </p>
          <div>
            <FieldLabel>Restart Date</FieldLabel>
            <Input
              type="date"
              required
              min={resumingSource?.startDate}
              value={restartDate}
              onChange={(e) => {
                setRestartDate(e.target.value);
                setResumeError(null);
              }}
            />
          </div>

          {resumeError && (
            <p className="text-[12px] text-red-600 dark:text-red-400">{resumeError}</p>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setResumingSource(null)}
            >
              Cancel
            </Button>
            <Button type="submit" size="sm">
              Resume Schedule
            </Button>
          </div>
        </form>
      </Modal>

      {/* Mark Expected Allowance Received Modal */}
      <Modal
        open={Boolean(receivingRecord)}
        onClose={() => setReceivingRecord(null)}
        title="Mark Allowance Received"
        subtitle={receivingRecord?.sourceNameSnapshot}
      >
        <form onSubmit={handleConfirmReceive} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <FieldLabel>
                Received Amount ({receivingRecord?.currency ?? 'USD'})
              </FieldLabel>
              <Input
                type="text"
                inputMode={receivingRecord?.currency === 'KHR' ? 'numeric' : 'decimal'}
                required
                autoFocus
                value={receiveAmount}
                onChange={(e) => {
                  setReceiveAmount(e.target.value);
                  setReceiveError(null);
                }}
                className="font-mono tabular-nums"
              />
            </div>
            <div>
              <FieldLabel>Received Date</FieldLabel>
              <Input
                type="date"
                required
                value={receiveDate}
                onChange={(e) => {
                  setReceiveDate(e.target.value);
                  setReceiveError(null);
                }}
              />
            </div>
          </div>

          <div>
            <FieldLabel>Notes (Optional)</FieldLabel>
            <Input
              type="text"
              value={receiveNotes}
              onChange={(e) => setReceiveNotes(e.target.value)}
              placeholder="Optional note"
            />
          </div>

          {receiveError && (
            <p className="text-[12px] text-red-600 dark:text-red-400">{receiveError}</p>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setReceivingRecord(null)}
            >
              Cancel
            </Button>
            <Button type="submit" size="sm">
              Confirm Received
            </Button>
          </div>
        </form>
      </Modal>

      {/* Log Manual Allowance Modal */}
      <Modal
        open={manualModalOpen}
        onClose={() => setManualModalOpen(false)}
        title="Log Manual Allowance"
      >
        <form onSubmit={handleSaveManual} className="space-y-4">
          <div>
            <FieldLabel>Description</FieldLabel>
            <Input
              type="text"
              required
              autoFocus
              value={manualTitle}
              onChange={(e) => setManualTitle(e.target.value)}
              placeholder="e.g. Family Support or Bonus Allowance"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <FieldLabel>Currency</FieldLabel>
              <Select
                value={manualCurrency}
                onChange={(e) => {
                  setManualCurrency(e.target.value as CurrencyCode);
                  setManualError(null);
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
                inputMode={manualCurrency === 'KHR' ? 'numeric' : 'decimal'}
                required
                value={manualAmount}
                onChange={(e) => {
                  setManualAmount(e.target.value);
                  setManualError(null);
                }}
                placeholder={manualCurrency === 'KHR' ? '50000' : '100.00'}
                className="font-mono tabular-nums"
              />
            </div>
            <div>
              <FieldLabel>Status</FieldLabel>
              <Select
                value={manualStatus}
                onChange={(e) => setManualStatus(e.target.value as 'received' | 'expected')}
              >
                <option value="received">Received</option>
                <option value="expected">Expected</option>
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <FieldLabel>Date</FieldLabel>
              <Input
                type="date"
                required
                value={manualDate}
                onChange={(e) => setManualDate(e.target.value)}
              />
            </div>
            <div>
              <FieldLabel>Notes (Optional)</FieldLabel>
              <Input
                type="text"
                value={manualNotes}
                onChange={(e) => setManualNotes(e.target.value)}
                placeholder="Optional note"
              />
            </div>
          </div>

          {manualError && (
            <p className="text-[12px] text-red-600 dark:text-red-400">{manualError}</p>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setManualModalOpen(false)}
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
