import type { AllowanceFrequency, AllowanceRecord, AllowanceSource } from '../types/lifeos.ts';

export interface CalendarTuple {
  year: number;
  month: number; // 1-12
  day: number; // 1-31
}

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function daysInMonth(year: number, month: number): number {
  switch (month) {
    case 2:
      return isLeapYear(year) ? 29 : 28;
    case 4:
    case 6:
    case 9:
    case 11:
      return 30;
    default:
      return 31;
  }
}

export function parseISODateTuple(iso: string): CalendarTuple | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const [yStr, mStr, dStr] = iso.split('-');
  const year = Number(yStr);
  const month = Number(mStr);
  const day = Number(dStr);
  if (month < 1 || month > 12) return null;
  const maxDay = daysInMonth(year, month);
  if (day < 1 || day > maxDay) return null;
  return { year, month, day };
}

export function formatDateTupleISO(tuple: CalendarTuple): string {
  return `${String(tuple.year).padStart(4, '0')}-${String(tuple.month).padStart(2, '0')}-${String(tuple.day).padStart(2, '0')}`;
}

export function addDaysISO(iso: string, offsetDays: number): string {
  const tuple = parseISODateTuple(iso);
  if (!tuple) {
    throw new Error(`Invalid ISO date: ${iso}`);
  }
  const utc = Date.UTC(tuple.year, tuple.month - 1, tuple.day + offsetDays);
  const d = new Date(utc);
  return `${String(d.getUTCFullYear()).padStart(4, '0')}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
}

export function addMonthsClampedISO(anchor: CalendarTuple, monthOffset: number): string {
  const totalMonths = anchor.year * 12 + (anchor.month - 1) + monthOffset;
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonth = (totalMonths % 12) + 1;
  const clampedDay = Math.min(anchor.day, daysInMonth(targetYear, targetMonth));
  return formatDateTupleISO({ year: targetYear, month: targetMonth, day: clampedDay });
}

export function formatFrequencyLabel(frequency: AllowanceFrequency): string {
  switch (frequency) {
    case 'daily':
      return 'Daily';
    case 'weekly':
      return 'Weekly';
    case 'monthly':
      return 'Monthly';
    case 'one_time':
      return 'One-time';
  }
}

function getEffectiveAnchorDate(source: AllowanceSource): string {
  if (source.resumedFromDate && source.resumedFromDate > source.startDate) {
    return source.resumedFromDate;
  }
  return source.startDate;
}

interface GeneratedOccurrence {
  scheduledDate: string;
  periodKey: string;
}

const MAX_OCCURRENCES_PER_SYNC = 2000;

export function generateExpectedOccurrencesForSource(
  source: AllowanceSource,
  asOfDateISO: string
): GeneratedOccurrence[] {
  // Paused sources NEVER generate or backfill occurrences.
  if (source.status !== 'active') return [];

  const anchorISO = getEffectiveAnchorDate(source);
  const anchorTuple = parseISODateTuple(anchorISO);
  if (!anchorTuple || !parseISODateTuple(asOfDateISO)) return [];

  const upperBoundISO =
    source.endDate && parseISODateTuple(source.endDate) && source.endDate < asOfDateISO
      ? source.endDate
      : asOfDateISO;

  if (anchorISO > upperBoundISO) return [];

  const results: GeneratedOccurrence[] = [];

  if (source.frequency === 'one_time') {
    results.push({
      scheduledDate: anchorISO,
      periodKey: `one-time:${source.startDate}`,
    });
    return results;
  }

  if (source.frequency === 'daily') {
    let cursor = anchorISO;
    let count = 0;
    while (cursor <= upperBoundISO && count < MAX_OCCURRENCES_PER_SYNC) {
      results.push({ scheduledDate: cursor, periodKey: cursor });
      cursor = addDaysISO(cursor, 1);
      count += 1;
    }
    return results;
  }

  if (source.frequency === 'weekly') {
    let cursor = anchorISO;
    let count = 0;
    while (cursor <= upperBoundISO && count < MAX_OCCURRENCES_PER_SYNC) {
      results.push({ scheduledDate: cursor, periodKey: cursor });
      cursor = addDaysISO(cursor, 7);
      count += 1;
    }
    return results;
  }

  // Monthly with leap-year and month-end clamping
  let monthOffset = 0;
  while (monthOffset < MAX_OCCURRENCES_PER_SYNC) {
    const scheduledDate = addMonthsClampedISO(anchorTuple, monthOffset);
    if (scheduledDate > upperBoundISO) break;
    results.push({
      scheduledDate,
      periodKey: scheduledDate.slice(0, 7),
    });
    monthOffset += 1;
  }
  return results;
}

/**
 * Deterministically materializes due occurrences up to `asOfDateISO` for active sources.
 * Deduplicates strictly by (sourceId, periodKey), never alters existing received/skipped/expected records,
 * and never backfills missed dates while paused.
 */
export function syncAllowanceSchedule(
  sources: AllowanceSource[],
  existingRecords: AllowanceRecord[],
  asOfDateISO: string
): { records: AllowanceRecord[]; addedCount: number } {
  const seenKeys = new Set<string>();
  for (const rec of existingRecords) {
    if (rec.sourceId) {
      seenKeys.add(`${rec.sourceId}::${rec.periodKey}`);
    }
  }

  const newRecords: AllowanceRecord[] = [];

  for (const source of sources) {
    if (source.status !== 'active') continue;
    const occurrences = generateExpectedOccurrencesForSource(source, asOfDateISO);
    for (const occ of occurrences) {
      const dedupKey = `${source.id}::${occ.periodKey}`;
      if (seenKeys.has(dedupKey)) continue;
      seenKeys.add(dedupKey);
      newRecords.push({
        id: `alwrec-${source.id}-${occ.periodKey.replace(/:/g, '-')}`,
        sourceId: source.id,
        sourceNameSnapshot: source.name,
        currency: source.currency,
        periodKey: occ.periodKey,
        scheduledDate: occ.scheduledDate,
        expectedAmountMinor: source.amountMinor,
        receivedAmountMinor: null,
        receivedDate: null,
        status: 'expected',
        isManual: false,
        createdAt: asOfDateISO,
      });
    }
  }

  if (newRecords.length === 0) {
    return { records: existingRecords, addedCount: 0 };
  }

  return {
    records: [...newRecords, ...existingRecords],
    addedCount: newRecords.length,
  };
}
