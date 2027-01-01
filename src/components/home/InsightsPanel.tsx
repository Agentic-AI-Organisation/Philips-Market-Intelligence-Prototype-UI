import { Bell } from 'lucide-react';
import { useCallback, useEffect, useState, type ReactNode } from 'react';

import {
  insightTitle,
  type InsightItem,
  type InsightSort,
  type InsightsService,
} from '~/api/insights';
import type { PageRequest } from '~/api/pagination';
import { AccountLogo } from '~/components/AccountLogo';
import { useServerPagination } from '~/components/pagination/useServerPagination';
import { plainCitedText } from '~/utils/citations';
import { formatRelativeDay } from '~/utils/relativeDay';

import { InsightDetailDialog } from './InsightDetailDialog';
import { PagedListView } from './ListStates';
import { insightPeriodStart, pageOfInsights } from './insightFilter';

/** Insights shown per page. */
const HOME_PAGE_SIZE = 20;

export function InsightsPanel({
  service,
  sort,
  accountId = '',
  loadAll,
  sentWithinDays = 0,
  query = '',
  signalTitle = '',
  emptyTitle,
  emptyText,
  loadingView,
  showAccount = true,
  onOpen,
  onLoadingChange,
}: {
  service: InsightsService;
  sort: InsightSort;
  /** '' = all accounts (server paging); else only this account's insights. */
  accountId?: string;
  /** Whole feed, needed to filter by account or date (GET /insights can't). */
  loadAll?: () => Promise<InsightItem[]>;
  /** Only insights sent in the last N days; 0 = all time. */
  sentWithinDays?: number;
  /** Account mode only: text search within the account's insights. */
  query?: string;
  /** Account mode only: one signal ('' = any). */
  signalTitle?: string;
  /** Overrides the empty-state copy (e.g. on the Account page). */
  emptyTitle?: string;
  emptyText?: string;
  /** Replaces the skeleton rows while loading (Account page). */
  loadingView?: ReactNode;
  /** false on the Account page: rows and dialog skip the logo and name. */
  showAccount?: boolean;
  /**
   * Opens a clicked row instead of the panel's own dialog (the Account page
   * keeps the open insight in the URL, ?insight=).
   */
  onOpen?: (item: InsightItem) => void;
  /** Told whenever loading starts or ends (Home veils the whole page). */
  onLoadingChange?: (loading: boolean) => void;
}) {
  const byPeriod = sentWithinDays > 0;
  const filtering = Boolean((accountId || byPeriod) && loadAll);
  // Unfiltered: one server page per request. Filtered: page the cached
  // whole feed in the browser — same hook, so loading/error/retry and the
  // pager behave identically (a new account or sort resets to page 1).
  const fetchPage = useCallback(
    (request: PageRequest) =>
      (accountId || byPeriod) && loadAll
        ? loadAll().then((all) =>
            pageOfInsights(all, accountId, sort, request, {
              query,
              signalTitle,
              // Window measured from each fetch, so a reload stays current.
              sentSinceMs: insightPeriodStart(sentWithinDays),
            })
          )
        : service.list({ ...request, sort }),
    [
      service,
      sort,
      accountId,
      byPeriod,
      sentWithinDays,
      loadAll,
      query,
      signalTitle,
    ]
  );
  // Fixed page size (no picker on Home), capped by the endpoint's max.
  const list = useServerPagination(
    fetchPage,
    Math.min(HOME_PAGE_SIZE, service.maxLimit),
    // Everything fetchPage reads (the service itself is fixed per app).
    [
      'insights',
      { filtering, sort, accountId, sentWithinDays, query, signalTitle },
    ]
  );
  useEffect(() => {
    onLoadingChange?.(list.loading);
  }, [list.loading, onLoadingChange]);
  // Gone (e.g. another tab): it no longer loads anything.
  useEffect(() => () => onLoadingChange?.(false), [onLoadingChange]);
  const [selected, setSelected] = useState<InsightItem | null>(null);
  const closeDialog = useCallback(() => setSelected(null), []);

  return (
    <>
      <PagedListView
        list={list}
        noun="insights"
        emptyIcon={Bell}
        emptyTitle={emptyTitle ?? emptyCopy(filtering, accountId, byPeriod)[0]}
        emptyText={emptyText ?? emptyCopy(filtering, accountId, byPeriod)[1]}
        getKey={(item) => item.id}
        loadingView={loadingView}
        renderItem={(item) => (
          <InsightRow
            item={item}
            onOpen={onOpen ?? setSelected}
            showAccount={showAccount}
          />
        )}
      />
      {selected && (
        <InsightDetailDialog
          insight={selected}
          service={service}
          onClose={closeDialog}
          showAccount={showAccount}
        />
      )}
    </>
  );
}

/** [title, text] for the empty list, by which filters are active. */
function emptyCopy(
  filtering: boolean,
  accountId: string,
  byPeriod: boolean
): [string, string] {
  if (!filtering)
    return [
      'No insights yet',
      'Insights sent to you about your accounts will appear here.',
    ];
  if (accountId && byPeriod)
    return [
      'No insights for this account in this period',
      'Choose a longer period, or another account.',
    ];
  if (byPeriod)
    return ['No insights in this period', 'Choose a longer period.'];
  return [
    'No insights for this account',
    'Choose another account, or show all accounts.',
  ];
}

function InsightRow({
  item,
  onOpen,
  showAccount,
}: {
  item: InsightItem;
  onOpen: (item: InsightItem) => void;
  showAccount: boolean;
}) {
  const sentAt = (
    <time
      dateTime={item.sent_at}
      title={new Date(item.sent_at).toLocaleString()}
      className="shrink-0 text-xs text-gray-400"
    >
      {formatRelativeDay(item.sent_at)}
    </time>
  );
  return (
    <button
      type="button"
      onClick={() => onOpen(item)}
      className="flex w-full items-start gap-3 px-5 py-3 text-left outline-hidden transition-colors hover:bg-gray-50 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-500"
    >
      {showAccount && (
        <AccountLogo
          accountId={item.account_id}
          name={item.hospital_name}
          hasLogo={item.has_logo}
          size={28}
          roundedClassName="rounded-md"
          className="mt-0.5 shrink-0"
        />
      )}
      <div className="min-w-0 flex-1">
        {showAccount ? (
          <>
            <div className="flex items-baseline justify-between gap-3">
              <p className="truncate text-xs text-gray-500">
                {item.hospital_name}
              </p>
              {sentAt}
            </div>
            <p className="truncate text-sm font-semibold text-gray-900">
              {insightTitle(item)}
            </p>
          </>
        ) : (
          <div className="flex items-baseline justify-between gap-3">
            <p className="truncate text-sm font-semibold text-gray-900">
              {insightTitle(item)}
            </p>
            {sentAt}
          </div>
        )}
        {/* One-line preview: citation markers/URLs stripped; the dialog shows them. */}
        <p className="truncate text-sm text-gray-500">
          {plainCitedText(item.message)}
        </p>
      </div>
    </button>
  );
}
