import { ArrowUpDown } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';

import { homeServices } from '~/api/homeServices';
import type { InsightItem, InsightSort, InsightsService } from '~/api/insights';
import { CenteredLoading } from '~/components/CenteredLoading';
import { InsightDetailDialog } from '~/components/home/InsightDetailDialog';
import { InsightsPanel } from '~/components/home/InsightsPanel';
import { insightSignalOptions } from '~/components/home/insightFilter';
import { useAllInsights } from '~/components/home/useAllInsights';
import {
  FilterSelect,
  SearchInput,
} from '~/components/listControls/ListControls';
import { useDebouncedValue } from '~/components/listControls/useDebouncedValue';

import { AccountSection } from './AccountSection';
import { useLinkedInsight, type LinkedInsight } from './useLinkedInsight';

const SORT_LABEL: Record<InsightSort, string> = {
  desc: 'Newest',
  asc: 'Oldest',
};

const ANY_SIGNAL = '';

/**
 * Account page → Insights: the Home "Insights" feed, scoped to one account.
 * GET /insights has no account parameter, so — exactly like Home's account
 * filter — the user's whole feed is loaded once (useAllInsights) and this
 * account's rows are searched, filtered, sorted and paged in the browser by
 * the same InsightsPanel.
 *
 * The open insight lives in the page URL (?insight=), so a refresh, a
 * shared link or a notification email's link reopens it: `linkedInsightId`
 * is that param, a row click calls `onLinkedInsightOpen` and closing calls
 * `onLinkedInsightClose`. Without `onLinkedInsightOpen`, rows open in the
 * panel's own dialog, as on Home.
 */
export function AccountInsights({
  accountId,
  service = homeServices.insights,
  linkedInsightId,
  onLinkedInsightOpen,
  onLinkedInsightClose,
}: {
  accountId: string;
  service?: InsightsService;
  linkedInsightId?: string | null;
  onLinkedInsightOpen?: (insightId: number) => void;
  onLinkedInsightClose?: () => void;
}) {
  const [sort, setSort] = useState<InsightSort>('desc');
  const [query, setQuery] = useState('');
  const [signalTitle, setSignalTitle] = useState(ANY_SIGNAL);
  const debouncedQuery = useDebouncedValue(query.trim());
  const allInsights = useAllInsights(service);
  const { load } = allInsights;

  // The panel loads the feed on its first fetch too; starting here as well
  // fills the Signal filter without waiting for that.
  useEffect(() => {
    load().catch(() => {
      // Shown by the panel's own error state (with Try again).
    });
  }, [load]);

  const signalOptions = useMemo(() => {
    const options = insightSignalOptions(allInsights.items ?? [], accountId);
    return [
      [ANY_SIGNAL, 'All signals'] as const,
      ...options.map((o) => [o.value, `${o.label} (${o.count})`] as const),
    ];
  }, [allInsights.items, accountId]);

  const filtered = Boolean(debouncedQuery || signalTitle);
  const [clicked, setClicked] = useState<InsightItem | null>(null);
  const linked = useLinkedInsight(service, linkedInsightId, accountId, clicked);
  const closeLinked = onLinkedInsightClose ?? (() => {});
  const openRow = useCallback(
    (item: InsightItem) => {
      setClicked(item);
      onLinkedInsightOpen?.(item.id);
    },
    [onLinkedInsightOpen]
  );

  return (
    <AccountSection
      headingId="account-insights-heading"
      title="Insights"
      hideHeader
      toolbar={
        <>
          <SearchInput
            label="Search insights"
            value={query}
            onChange={setQuery}
          />
          <FilterSelect
            label="Signal"
            value={signalTitle}
            neutralValue={ANY_SIGNAL}
            onChange={setSignalTitle}
            options={signalOptions}
          />
          <button
            type="button"
            onClick={() => setSort((s) => (s === 'desc' ? 'asc' : 'desc'))}
            aria-label={`Sort: ${SORT_LABEL[sort]}. Switch to ${
              SORT_LABEL[sort === 'desc' ? 'asc' : 'desc']
            } first`}
            className="flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-sm font-medium text-gray-700 outline-hidden transition-colors hover:bg-gray-50 focus-visible:ring-2 focus-visible:ring-brand-500"
          >
            <ArrowUpDown size={14} aria-hidden="true" />
            Sort: {SORT_LABEL[sort]}
          </button>
        </>
      }
    >
      <LinkedInsightNotice
        state={linked.state}
        onRetry={linked.retry}
        onDismiss={closeLinked}
      />
      <div className="overflow-hidden rounded-xl border border-gray-200 bg-white">
        <InsightsPanel
          service={service}
          sort={sort}
          accountId={accountId}
          loadAll={load}
          showAccount={false}
          onOpen={onLinkedInsightOpen ? openRow : undefined}
          query={debouncedQuery}
          signalTitle={signalTitle}
          loadingView={<CenteredLoading label="Loading insights…" />}
          emptyTitle={
            filtered ? 'No insights match your search' : 'No insights yet'
          }
          emptyText={
            filtered
              ? 'Try different words, or choose All signals.'
              : 'Insights sent to you about this account will appear here.'
          }
        />
      </div>
      {linked.state.status === 'ready' && (
        <InsightDetailDialog
          insight={linked.state.insight}
          service={service}
          onClose={closeLinked}
          showAccount={false}
        />
      )}
    </AccountSection>
  );
}

/** Status of the linked insight while it isn't open: loading or failed. */
function LinkedInsightNotice({
  state,
  onRetry,
  onDismiss,
}: {
  state: LinkedInsight;
  onRetry: () => void;
  onDismiss: () => void;
}) {
  if (state.status === 'loading') {
    return (
      <p role="status" className="mb-3 text-sm text-gray-500">
        Opening insight…
      </p>
    );
  }
  if (state.status !== 'unavailable' && state.status !== 'error') return null;
  const linkButton =
    'rounded-md font-medium underline outline-hidden hover:text-red-900 focus-visible:ring-2 focus-visible:ring-brand-500';
  return (
    <div
      role="alert"
      className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
    >
      <span className="min-w-0 flex-1">
        {state.status === 'unavailable'
          ? "This insight isn't available. It may have been removed, or you may not have access to it. This account's other insights are below."
          : `Couldn't open this insight. ${state.message}`}
      </span>
      {state.status === 'error' && (
        <button type="button" onClick={onRetry} className={linkButton}>
          Try again
        </button>
      )}
      <button type="button" onClick={onDismiss} className={linkButton}>
        Dismiss
      </button>
    </div>
  );
}
