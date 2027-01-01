import { axiosInstance, isAPIError } from '~/utils/apiClient';

import { ApiError } from './client';

export interface AccountSignal {
  id: number;
  account_id: string;
  signal_title: string;
  signal_prompt: string;
  signal_output: string;
  created_at: string;
  updated_at: string;
  owner_user_id?: string | number | null;
  is_standard?: boolean;
  /** Catalog id for a standard row — None for a personal row. */
  standard_column_id?: number | null;
  /** Stable cross-account id for a personal row — None for a standard row.
   * The id to pass as signal_id for a cell-level refresh. */
  signal_group_id?: number | null;
  /**
   * Citation url -> source category (e.g. "External research: News
   * Mentions"); empty/absent for older rows.
   */
  citation_sources?: Record<string, string> | null;
  column_order?: number | null;
}

// Display order for the known titles; any extra titles the backend sends
// are appended alphabetically after these.
export const KNOWN_SIGNAL_TYPES = [
  'C-Suite Change',
  'New Acquisition',
  'New Construction Site',
] as const;

const SIGNAL_TYPE_LABELS: Record<string, string> = {
  c_suite_change: 'C-Suite Change',
  new_acquisition: 'New Acquisition',
  new_construction_site: 'New Construction Site',
};

type AnySignal = Partial<AccountSignal> & {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  [k: string]: any;
};

export function signalKey(row: AnySignal | null | undefined): string {
  const title = row?.signal_title ?? row?.signal_type;
  return typeof title === 'string' && title.trim() !== '' ? title : 'Unknown';
}

export function signalTypeLabel(signalType: unknown) {
  if (typeof signalType !== 'string' || signalType.trim() === '') {
    return 'Unknown';
  }
  if (SIGNAL_TYPE_LABELS[signalType]) return SIGNAL_TYPE_LABELS[signalType];
  // Already-human titles ("C-Suite Change") pass through untouched.
  if (!signalType.includes('_')) return signalType;
  return signalType
    .split('_')
    .map((w) => (w ? w.charAt(0).toUpperCase() + w.slice(1) : w))
    .join(' ');
}

/** Newest timestamp for a row — prefers updated_at, falls back for legacy rows. */
export function signalDate(row: AnySignal | null | undefined): string {
  const v =
    row?.updated_at ?? row?.created_at ?? row?.signal_date ?? row?.generated_at;
  return typeof v === 'string' ? v : '';
}

/** Main body text for a row — prefers signal_output, falls back for legacy rows. */
export function signalText(row: AnySignal | null | undefined): string {
  const v = row?.signal_output ?? row?.description ?? row?.title;
  return typeof v === 'string' ? v : '';
}

const MAX_HEADLINE = 90;

/**
 * Bold card heading derived from signal_output, since the new API has no
 * per-item title (signal_title is the column, identical for every card).
 * Takes the first sentence, truncated at a word boundary — e.g. the long
 * Sanford merger output becomes "Sanford Health recently completed a
 * merger with Marshfield Clinic…".
 */
export function signalHeadline(row: AnySignal | null | undefined): string {
  const text = signalText(row).replace(/\s+/g, ' ').trim();
  if (!text) return signalKey(row);
  const firstSentence = text.match(/^[^.!?]+[.!?]/)?.[0].trim() ?? text;
  if (firstSentence.length <= MAX_HEADLINE) return firstSentence;
  const cut = firstSentence.slice(0, MAX_HEADLINE);
  const atWord = cut.lastIndexOf(' ');
  return `${(atWord > 40 ? cut.slice(0, atWord) : cut).trimEnd()}…`;
}

/** "2026-08-06" -> "6 Aug 2026". Also accepts full ISO datetimes via updated_at/created_at. */
export function formatSignalDate(isoDate: unknown): string {
  if (typeof isoDate !== 'string' || isoDate.trim() === '') return '—';
  const dayPart = isoDate.slice(0, 10);
  const [y, m, d] = dayPart.split('-').map(Number);
  if (y && m && d) {
    return new Date(y, m - 1, d).toLocaleDateString('en-GB', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  }
  const parsed = new Date(isoDate);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toLocaleDateString('en-GB', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  }
  return isoDate;
}

export type SignalsByAccount = Map<string, Map<string, AccountSignal[]>>;

/** Group rows by account, then signal title, newest first by updated_at. */
export function groupSignals(rows: AccountSignal[]): SignalsByAccount {
  const byAccount: SignalsByAccount = new Map();
  for (const row of rows) {
    if (!row || typeof row.account_id !== 'string') continue;
    const key = signalKey(row);
    let byType = byAccount.get(row.account_id);
    if (!byType) {
      byType = new Map();
      byAccount.set(row.account_id, byType);
    }
    const list = byType.get(key) ?? [];
    list.push(row);
    byType.set(key, list);
  }
  for (const byType of byAccount.values()) {
    for (const list of byType.values()) {
      list.sort((a, b) => (signalDate(a) < signalDate(b) ? 1 : -1));
    }
  }
  return byAccount;
}

/** Title -> its column_order (the minimum across that title's rows). */
export function columnOrderByTitle(
  rows: ReadonlyArray<AnySignal>
): Map<string, number> {
  const orderByTitle = new Map<string, number>();
  for (const r of rows) {
    const o = r?.column_order;
    if (typeof o !== 'number' || !Number.isFinite(o)) continue;
    const key = signalKey(r);
    const prev = orderByTitle.get(key);
    if (prev === undefined || o < prev) orderByTitle.set(key, o);
  }
  return orderByTitle;
}

/**
 * Moves `from` next to `to` (before or after it). Returns the same array
 * reference when nothing changes.
 */
export function moveColumn(
  order: readonly string[],
  from: string,
  to: string,
  place: 'before' | 'after'
): readonly string[] {
  if (from === to || !order.includes(from) || !order.includes(to)) {
    return order;
  }
  const rest = order.filter((t) => t !== from);
  const at = rest.indexOf(to) + (place === 'after' ? 1 : 0);
  const next = [...rest.slice(0, at), from, ...rest.slice(at)];
  return next.every((t, i) => t === order[i]) ? order : next;
}

/**
 * column_order values that make the table follow `newOrder`. Reuses the
 * columns' existing order values (so hidden columns keep their slots and
 * nothing collides); when some are missing or duplicated, numbers them
 * sequentially from the lowest existing value. Only changed titles are
 * returned — one save per entry.
 */
export function columnOrderUpdates(
  newOrder: readonly string[],
  current: ReadonlyMap<string, number>
): { title: string; order: number }[] {
  const values = newOrder
    .map((t) => current.get(t))
    .filter((v): v is number => typeof v === 'number');
  const distinct = new Set(values).size === values.length;
  const slots =
    values.length === newOrder.length && distinct
      ? [...values].sort((a, b) => a - b)
      : newOrder.map((_, i) => (values.length ? Math.min(...values) : 1) + i);
  return newOrder
    .map((title, i) => ({ title, order: slots[i] }))
    .filter(({ title, order }) => current.get(title) !== order);
}

/**
 * Column order: titles with a column_order come first (ascending; a title's
 * order is the minimum across its rows; ties fall back to the default order).
 * Remaining titles: known titles first, extras alphabetically.
 */
export function signalColumns(rows: AccountSignal[]): string[] {
  const known = KNOWN_SIGNAL_TYPES as readonly string[];
  const seen = new Set(rows.map((r) => signalKey(r)));
  const orderByTitle = columnOrderByTitle(rows);

  const defaultOrder = [
    ...known.filter((t) => seen.has(t)),
    ...[...seen].filter((t) => !known.includes(t)).sort(),
  ];
  const rank = new Map(defaultOrder.map((t, i) => [t, i]));

  const ordered = [...orderByTitle.keys()].sort(
    (a, b) =>
      orderByTitle.get(a)! - orderByTitle.get(b)! || rank.get(a)! - rank.get(b)!
  );
  return [...ordered, ...defaultOrder.filter((t) => !orderByTitle.has(t))];
}

async function req<T>(path: string): Promise<T> {
  try {
    const response = await axiosInstance.request<T>({
      method: 'get',
      url: path,
    });
    return response.data;
  } catch (error) {
    if (isAPIError(error)) {
      const detail =
        (error.response?.data as { detail?: string } | undefined)?.detail ??
        error.message;
      throw new ApiError(error.response?.status ?? 0, detail);
    }
    throw error;
  }
}

export const signalColumnsApi = {
  // GET /personal-signals — standard + personal signals for the given accounts
  // (one ?account_id= per id). Cells group client-side.
  list: (accountIds?: string[]) => {
    const qs = (accountIds ?? [])
      .map((id) => `account_id=${encodeURIComponent(id)}`)
      .join('&');
    return req<AccountSignal[]>(
      qs ? `/personal-signals?${qs}` : '/personal-signals'
    );
  },
};
