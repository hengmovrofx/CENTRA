import type { CurrencyCode } from '../types/lifeos';
import { toLocalDateISO } from '../services/seedData';
import { formatMinorCurrency } from './money';

export function formatCurrency(
  amountMinor: number | bigint,
  currency: CurrencyCode = 'USD',
  options?: { signed?: boolean; compact?: boolean }
): string {
  return formatMinorCurrency(amountMinor, currency, options);
}

export function formatCompactCurrency(
  amountMinor: number | bigint,
  currency: CurrencyCode = 'USD'
): string {
  return formatMinorCurrency(amountMinor, currency, { compact: true });
}

export function formatShortDate(dateISO: string): string {
  const today = toLocalDateISO(new Date());
  const dToday = new Date(`${today}T00:00:00`);
  const dTarget = new Date(`${dateISO}T00:00:00`);
  const diffDays = Math.round((dTarget.getTime() - dToday.getTime()) / (1000 * 60 * 60 * 24));

  if (diffDays === 0) return 'Today';
  if (diffDays === 1) return 'Tomorrow';
  if (diffDays === -1) return 'Yesterday';

  return dTarget.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  });
}

export function formatFullDate(date: Date = new Date()): string {
  return date.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
}

export function getTimeGreeting(name: string): string {
  const hour = new Date().getHours();
  const firstName = name.split(' ')[0] || 'there';
  if (hour < 12) return `Good morning, ${firstName}`;
  if (hour < 17) return `Good afternoon, ${firstName}`;
  return `Good evening, ${firstName}`;
}

export function isDatePast(dateISO: string): boolean {
  const today = toLocalDateISO(new Date());
  return dateISO < today;
}
