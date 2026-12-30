import { EXPENSE_CATEGORIES, TRIP_TYPES } from './schemas';

export const CURRENCIES = [
  { code: 'USD', symbol: '$', label: 'US Dollar' },
  { code: 'EUR', symbol: '€', label: 'Euro' },
  { code: 'GBP', symbol: '£', label: 'British Pound' },
  { code: 'CAD', symbol: 'CA$', label: 'Canadian Dollar' },
  { code: 'AUD', symbol: 'A$', label: 'Australian Dollar' },
  { code: 'JPY', symbol: '¥', label: 'Japanese Yen' },
  { code: 'INR', symbol: '₹', label: 'Indian Rupee' },
  { code: 'AED', symbol: 'AED', label: 'UAE Dirham' },
] as const;

export const TRIP_TYPE_META: Record<
  (typeof TRIP_TYPES)[number],
  { emoji: string; gradient: string }
> = {
  Travel: { emoji: '✈️', gradient: 'from-indigo-500/20 via-sky-500/15 to-violet-500/20' },
  Event: { emoji: '🎉', gradient: 'from-amber-500/20 via-orange-500/15 to-rose-500/20' },
  House: { emoji: '🏠', gradient: 'from-emerald-500/20 via-teal-500/15 to-cyan-500/20' },
  Roommates: { emoji: '🛋️', gradient: 'from-teal-500/20 via-emerald-500/15 to-sky-500/20' },
  Couple: { emoji: '💛', gradient: 'from-rose-500/20 via-pink-500/15 to-amber-500/20' },
  Other: { emoji: '🧾', gradient: 'from-slate-500/20 via-zinc-500/15 to-indigo-500/15' },
};

export function getTripTypeMeta(type: string) {
  return (
    TRIP_TYPE_META[type as (typeof TRIP_TYPES)[number]] || TRIP_TYPE_META.Other
  );
}

export const CATEGORY_META: Record<
  (typeof EXPENSE_CATEGORIES)[number],
  { emoji: string; color: string; tintClass: string }
> = {
  General: { emoji: '🧾', color: '#6B7280', tintClass: 'bg-slate-100 dark:bg-slate-800/70' },
  Food: { emoji: '🍽️', color: '#F97316', tintClass: 'bg-orange-100 dark:bg-orange-950/50' },
  Transport: { emoji: '🚗', color: '#3B82F6', tintClass: 'bg-blue-100 dark:bg-blue-950/50' },
  Lodging: { emoji: '🏨', color: '#5B5BD6', tintClass: 'bg-indigo-100 dark:bg-indigo-950/50' },
  Activity: { emoji: '🎟️', color: '#EC4899', tintClass: 'bg-pink-100 dark:bg-pink-950/50' },
  Groceries: { emoji: '🛒', color: '#16A34A', tintClass: 'bg-green-100 dark:bg-green-950/50' },
  Utilities: { emoji: '💡', color: '#EAB308', tintClass: 'bg-yellow-100 dark:bg-yellow-950/50' },
  Shopping: { emoji: '🛍️', color: '#A855F7', tintClass: 'bg-purple-100 dark:bg-purple-950/50' },
  Other: { emoji: '📌', color: '#64748B', tintClass: 'bg-zinc-100 dark:bg-zinc-800/70' },
};

export function getCategoryMeta(category: string | null | undefined) {
  return (
    CATEGORY_META[category as (typeof EXPENSE_CATEGORIES)[number]] ||
    CATEGORY_META.General
  );
}

/**
 * Format YYYY-MM-DD date string into friendly header labels:
 * Today, Yesterday, or "12 Dec" (with year if not current year).
 */
export function formatDateHeader(dateStr: string): string {
  const today = new Date();
  const todayStr = toIsoDate(today);

  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  const yesterdayStr = toIsoDate(yesterday);

  if (dateStr === todayStr) return 'Today';
  if (dateStr === yesterdayStr) return 'Yesterday';

  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return dateStr;

  const dateObj = new Date(y, m - 1, d);
  const sameYear = y === today.getFullYear();
  return dateObj.toLocaleDateString('en-US', {
    day: 'numeric',
    month: 'short',
    ...(sameYear ? {} : { year: 'numeric' }),
  });
}

export function toIsoDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getInitials(name: string | null | undefined, email?: string | null): string {
  const source = (name && name.trim()) || (email && email.split('@')[0]) || '?';
  const parts = source.trim().split(/\s+/);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}
