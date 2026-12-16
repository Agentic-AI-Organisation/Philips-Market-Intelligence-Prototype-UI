// Display formatting for the Account page's Contacts and Opportunities tabs.

/** Whole-unit currency amount; null when there is no amount. */
export function formatAmount(
  amount: number | null | undefined,
  currency: string | null | undefined
): string | null {
  if (amount === null || amount === undefined || !Number.isFinite(amount)) {
    return null;
  }
  if (!currency) return amount.toLocaleString();
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency,
      maximumFractionDigits: 0,
    }).format(amount);
  } catch {
    // Unknown currency code — still show the figure.
    return `${amount.toLocaleString()} ${currency}`;
  }
}

const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Milliseconds for an ISO date or datetime; NaN when unparseable. */
export function dateValue(value: string | null | undefined): number {
  if (!value) return NaN;
  const m = DATE_ONLY.exec(value);
  // A plain date is a calendar day: read it as local time, not UTC, so it
  // never shows as the day before.
  return m
    ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getTime()
    : Date.parse(value);
}

/** ISO date or datetime → e.g. "8 Dec 2026"; null when empty/invalid. */
export function formatDate(value: string | null | undefined): string | null {
  const ms = dateValue(value);
  if (Number.isNaN(ms)) return null;
  return new Date(ms).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

/** The URL only if it is http(s) — never render javascript: etc. as a link. */
export function safeHttpUrl(value: string | null | undefined): string | null {
  if (!value?.trim()) return null;
  try {
    const url = new URL(value.trim());
    return url.protocol === 'https:' || url.protocol === 'http:'
      ? url.href
      : null;
  } catch {
    return null;
  }
}

/** Case-insensitive "contains" over several optional fields. */
export function textMatches(
  query: string,
  ...fields: (string | null | undefined)[]
): boolean {
  const q = query.trim().toLowerCase();
  return !q || fields.some((f) => f?.toLowerCase().includes(q));
}

/** asc/desc compare with missing values always last. */
export function compareNullable<T>(
  a: T | null,
  b: T | null,
  dir: 'asc' | 'desc',
  cmp: (x: T, y: T) => number
): number {
  if (a === null || b === null) return a === b ? 0 : a === null ? 1 : -1;
  return dir === 'asc' ? cmp(a, b) : -cmp(a, b);
}

export const byText = (x: string, y: string) =>
  x.localeCompare(y, undefined, { sensitivity: 'base' });
export const byNumber = (x: number, y: number) => x - y;

/**
 * Locale for short amounts. Fixed, not the browser's: with English (India)
 * the compact form would be crores ("$1.75Cr"), so the same figure would read
 * differently from user to user. en-US gives K / M / B for everyone.
 */
export const COMPACT_AMOUNT_LOCALE = 'en-US';

/** Short currency amount, e.g. "$14.4M" for every user; null if none. */
export function formatCompactAmount(
  amount: number | null | undefined,
  currency: string | null | undefined
): string | null {
  if (amount === null || amount === undefined || !Number.isFinite(amount)) {
    return null;
  }
  try {
    return new Intl.NumberFormat(COMPACT_AMOUNT_LOCALE, {
      ...(currency ? { style: 'currency', currency } : {}),
      notation: 'compact',
      minimumFractionDigits: 0,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    // Unknown currency code — still show the figure.
    return `${new Intl.NumberFormat(COMPACT_AMOUNT_LOCALE, {
      notation: 'compact',
      maximumFractionDigits: 2,
    }).format(amount)} ${currency}`;
  }
}
