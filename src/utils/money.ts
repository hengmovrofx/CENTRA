import type { CurrencyCode } from '../types/lifeos.ts';

export const SUPPORTED_CURRENCIES: readonly CurrencyCode[] = ['USD', 'KHR'] as const;

export const CURRENCY_META: Record<
  CurrencyCode,
  {
    code: CurrencyCode;
    symbol: string;
    label: string;
    decimals: 0 | 2;
    minorUnitName: string;
  }
> = {
  USD: {
    code: 'USD',
    symbol: '$',
    label: 'US Dollar',
    decimals: 2,
    minorUnitName: 'cents',
  },
  KHR: {
    code: 'KHR',
    symbol: '៛',
    label: 'Cambodian Riel',
    decimals: 0,
    minorUnitName: 'riel',
  },
};

export function isSupportedCurrency(value: unknown): value is CurrencyCode {
  return value === 'USD' || value === 'KHR';
}

export function assertSafeIntegerMinor(value: number, label = 'amountMinor'): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value)) {
    throw new Error(`Invalid ${label}: expected safe integer minor units.`);
  }
  return value;
}

export function toBigIntMinor(value: number, label = 'amountMinor'): bigint {
  assertSafeIntegerMinor(value, label);
  return BigInt(value);
}

export function fromBigIntMinor(value: bigint, label = 'amountMinor'): number {
  if (value > BigInt(Number.MAX_SAFE_INTEGER) || value < BigInt(Number.MIN_SAFE_INTEGER)) {
    throw new Error(`${label} exceeds JavaScript safe integer range.`);
  }
  return Number(value);
}

export function addMinorUnits(a: number, b: number): number {
  return fromBigIntMinor(toBigIntMinor(a) + toBigIntMinor(b));
}

export function subtractMinorUnits(a: number, b: number): number {
  return fromBigIntMinor(toBigIntMinor(a) - toBigIntMinor(b));
}

export function sumMinorUnitsBigInt(values: readonly number[]): bigint {
  let total = 0n;
  for (const val of values) {
    total += toBigIntMinor(val);
  }
  return total;
}

export function sumMinorUnits(values: readonly number[]): number {
  return fromBigIntMinor(sumMinorUnitsBigInt(values));
}

export function calculatePercentOfBudget(spentMinor: number, limitMinor: number): number {
  const spent = toBigIntMinor(spentMinor, 'spentMinor');
  const limit = toBigIntMinor(limitMinor, 'limitMinor');
  if (limit <= 0n || spent <= 0n) return 0;
  const pct = (spent * 100n) / limit;
  if (pct > 10000n) return 10000;
  return Number(pct);
}

function formatBigIntWithCommas(value: bigint): string {
  const digits = value.toString();
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

export function formatMinorCurrency(
  minor: number | bigint,
  currency: CurrencyCode = 'USD',
  options?: { signed?: boolean; compact?: boolean }
): string {
  const rawBig = typeof minor === 'bigint' ? minor : toBigIntMinor(minor);
  const isNegative = rawBig < 0n;
  const abs = isNegative ? -rawBig : rawBig;
  const meta = CURRENCY_META[currency];
  const signPrefix = options?.signed ? (isNegative ? '-' : '+') : isNegative ? '-' : '';

  if (currency === 'KHR') {
    return `${signPrefix}${meta.symbol}${formatBigIntWithCommas(abs)}`;
  }

  const dollars = abs / 100n;
  const cents = abs % 100n;
  if (options?.compact && cents === 0n) {
    return `${signPrefix}${meta.symbol}${formatBigIntWithCommas(dollars)}`;
  }
  return `${signPrefix}${meta.symbol}${formatBigIntWithCommas(dollars)}.${cents.toString().padStart(2, '0')}`;
}

export function minorToInputString(minor: number, currency: CurrencyCode): string {
  const raw = toBigIntMinor(minor);
  if (raw < 0n) {
    throw new Error('Negative amounts cannot be formatted for positive input.');
  }
  if (currency === 'KHR') {
    return raw.toString();
  }
  const dollars = raw / 100n;
  const cents = raw % 100n;
  return `${dollars.toString()}.${cents.toString().padStart(2, '0')}`;
}

export type MoneyParseResult =
  | { ok: true; minor: number }
  | { ok: false; error: string };

/**
 * Parses a human-entered amount string into integer minor units using pure BigInt string math.
 * Never uses floating-point arithmetic or silent rounding.
 */
export function parseMoneyInputToMinor(
  rawInput: string,
  currency: CurrencyCode,
  options?: { allowZero?: boolean }
): MoneyParseResult {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return { ok: false, error: 'Amount is required.' };
  }
  if (/[eE]/.test(trimmed)) {
    return { ok: false, error: 'Scientific notation is not supported.' };
  }
  if (trimmed.startsWith('-') || trimmed.startsWith('+')) {
    return { ok: false, error: 'Enter a non-negative amount without signs.' };
  }
  if (/\s/.test(trimmed)) {
    return { ok: false, error: 'Amount cannot contain spaces.' };
  }

  // Strip thousand commas only if standard digit grouping or plain digits
  const normalized = trimmed.replace(/,/g, '');
  if (!/^\d+(\.\d+)?$/.test(normalized)) {
    return { ok: false, error: 'Enter a valid numeric amount.' };
  }

  const [intPart, fracPart] = normalized.split('.');

  if (currency === 'KHR') {
    if (fracPart !== undefined) {
      return {
        ok: false,
        error: 'KHR uses whole Riel without decimal places.',
      };
    }
    const val = BigInt(intPart);
    if (!options?.allowZero && val === 0n) {
      return { ok: false, error: 'Amount must be greater than 0.' };
    }
    if (val > BigInt(Number.MAX_SAFE_INTEGER)) {
      return { ok: false, error: 'Amount exceeds supported safe range.' };
    }
    return { ok: true, minor: Number(val) };
  }

  // USD: at most 2 decimal places, exact conversion to cents
  if (fracPart !== undefined && fracPart.length > 2) {
    return {
      ok: false,
      error: 'USD supports at most 2 decimal places (cents).',
    };
  }

  const paddedFrac = (fracPart ?? '').padEnd(2, '0');
  const cents = BigInt(intPart) * 100n + BigInt(paddedFrac);
  if (!options?.allowZero && cents === 0n) {
    return { ok: false, error: 'Amount must be greater than 0.' };
  }
  if (cents > BigInt(Number.MAX_SAFE_INTEGER)) {
    return { ok: false, error: 'Amount exceeds supported safe range.' };
  }
  return { ok: true, minor: Number(cents) };
}

/**
 * Strictly converts a legacy v1 decimal number or numeric string into integer minor units.
 * Rejects ambiguous precision (>2 decimals for USD, any decimal for KHR, scientific notation, NaN, negative)
 * rather than silently rounding.
 */
export function legacyAmountToMinorStrict(
  rawValue: unknown,
  currency: CurrencyCode,
  options?: { allowZero?: boolean }
): MoneyParseResult {
  if (typeof rawValue === 'number') {
    if (!Number.isFinite(rawValue)) {
      return { ok: false, error: 'Legacy amount is not finite.' };
    }
    if (rawValue < 0) {
      return { ok: false, error: 'Legacy amount cannot be negative.' };
    }
    const asString = rawValue.toString();
    if (/[eE]/.test(asString)) {
      return {
        ok: false,
        error: `Ambiguous legacy numeric precision (${asString}).`,
      };
    }
    return parseMoneyInputToMinor(asString, currency, options);
  }

  if (typeof rawValue === 'string') {
    return parseMoneyInputToMinor(rawValue, currency, options);
  }

  return { ok: false, error: 'Legacy amount must be a number or numeric string.' };
}
