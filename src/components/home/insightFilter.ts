import {
  insightTitle,
  type InsightItem,
  type InsightSort,
  type InsightsService,
} from '~/api/insights';
import type { PageRequest, PageResponse } from '~/api/pagination';
import type { SearchableOption } from '~/components/admin/SearchableSelect';

// Account filter for the Home "Insights" feed. GET /insights has no
// account parameter, so filtering loads the user's whole feed once and
// filters / sorts / pages it in the browser.

/** Safety cap on pages fetched (× maxLimit rows each). */
const MAX_PAGES = 50;

/** Every insight sent to the user, paged through at the endpoint's max. */
export async function fetchAllInsights(
  service: InsightsService,
  /**
   * Only insights sent at or after this time (epoch ms). Pages come newest
   * first, so loading stops at the first page reaching past it.
   */
  sentSinceMs?: number
): Promise<InsightItem[]> {
  const all: InsightItem[] = [];
  const limit = service.maxLimit;
  const inWindow = (item: InsightItem) =>
    sentSinceMs === undefined || Date.parse(item.sent_at) >= sentSinceMs;
  for (let offset = 0, guard = 0; guard < MAX_PAGES; guard++) {
    const res = await service.list({ limit, offset, sort: 'desc' });
    const kept = res.items.filter(inWindow);
    all.push(...kept);
    if (kept.length < res.items.length) break;
    if (res.items.length === 0 || offset + res.items.length >= res.total) break;
    offset += res.items.length;
  }
  return all;
}

/** One dropdown option per account that has insights, A→Z, with a count. */
export function insightAccountOptions(
  items: readonly InsightItem[]
): SearchableOption[] {
  const byAccount = new Map<string, { name: string; count: number }>();
  for (const item of items) {
    const entry = byAccount.get(item.account_id);
    if (entry) entry.count += 1;
    else
      byAccount.set(item.account_id, {
        name: item.hospital_name || item.account_id,
        count: 1,
      });
  }
  return [...byAccount.entries()]
    .map(([accountId, { name, count }]) => ({
      value: accountId,
      label: name,
      hint: String(count),
      keywords: [accountId],
    }))
    .sort((a, b) => a.label.localeCompare(b.label));
}

/** Narrows one account's insights further (Account page → Insights tab). */
export interface InsightMatch {
  /** Case-insensitive text in the title, signal or message. */
  query?: string;
  /** Exact signal_title; '' / undefined = any signal. */
  signalTitle?: string;
  /** Only insights sent at or after this time (epoch ms); undefined = any. */
  sentSinceMs?: number;
}

/** Home shows insights sent in the last 30 days only. */
export const HOME_INSIGHT_MAX_DAYS = 30;

/**
 * Home "sent within" filter, in days. Home shows at most the last 30 days,
 * so there is no "All time" and 30 is the default.
 */
export const INSIGHT_PERIOD_OPTIONS = [
  ['7', 'Last 7 days'],
  ['14', 'Last 14 days'],
  ['30', 'Last 30 days'],
] as const;

/** Home's default (and widest) period: the last 30 days. */
export const HOME_INSIGHT_PERIOD_DEFAULT = String(HOME_INSIGHT_MAX_DAYS);

const DAY_MS = 24 * 60 * 60 * 1000;

/** Start of a "last N days" window, or undefined for all time (0 / NaN). */
export function insightPeriodStart(
  days: number,
  now: number = Date.now()
): number | undefined {
  return Number.isFinite(days) && days > 0 ? now - days * DAY_MS : undefined;
}

function matches(
  item: InsightItem,
  { query, signalTitle, sentSinceMs }: InsightMatch
) {
  if (signalTitle && item.signal_title !== signalTitle) return false;
  // An unparseable sent_at can't be shown to be inside the window.
  if (sentSinceMs !== undefined && !(Date.parse(item.sent_at) >= sentSinceMs))
    return false;
  const q = query?.trim().toLowerCase();
  if (!q) return true;
  return `${insightTitle(item)} ${item.signal_title} ${item.message}`
    .toLowerCase()
    .includes(q);
}

/** One dropdown option per signal in one account's insights, A→Z. */
export function insightSignalOptions(
  items: readonly InsightItem[],
  accountId: string
): { value: string; label: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const item of items) {
    if (item.account_id !== accountId || !item.signal_title) continue;
    counts.set(item.signal_title, (counts.get(item.signal_title) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([value, count]) => ({ value, label: value, count }))
    .sort((a, b) => a.label.localeCompare(b.label));
}

/**
 * One page of the feed, ordered like GET /insights?sort=. `accountId` ''
 * keeps every account (Home's period filter on its own).
 */
export function pageOfInsights(
  items: readonly InsightItem[],
  accountId: string,
  sort: InsightSort,
  request: PageRequest,
  match: InsightMatch = {}
): PageResponse<InsightItem> {
  const time = (i: InsightItem) => Date.parse(i.sent_at) || 0;
  const rows = items
    .filter(
      (i) => (!accountId || i.account_id === accountId) && matches(i, match)
    )
    .sort((a, b) =>
      sort === 'asc'
        ? time(a) - time(b) || a.id - b.id
        : time(b) - time(a) || b.id - a.id
    );
  const limit = Math.max(1, request.limit ?? (rows.length || 1));
  const offset = Math.max(0, request.offset);
  return {
    items: rows.slice(offset, offset + limit),
    total: rows.length,
    limit,
    offset,
  };
}
