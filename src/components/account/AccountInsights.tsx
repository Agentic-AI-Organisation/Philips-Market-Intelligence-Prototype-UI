import { ArrowUpDown } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';

import { homeServices } from '~/api/homeServices';
import type { InsightSort, InsightsService } from '~/api/insights';
import { CenteredLoading } from '~/components/CenteredLoading';
import { InsightsPanel } from '~/components/home/InsightsPanel';
import { insightSignalOptions } from '~/components/home/insightFilter';
import { useAllInsights } from '~/components/home/useAllInsights';
import {
  FilterSelect,
  SearchInput,
} from '~/components/listControls/ListControls';
import { useDebouncedValue } from '~/components/listControls/useDebouncedValue';

import { AccountSection } from './AccountSection';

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
 */
export function AccountInsights({
  accountId,
  service = homeServices.insights,
}: {
  accountId: string;
  service?: InsightsService;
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
      <div className="overflow-hidden rounded-xl border border-gray-200 bg-white">
        <InsightsPanel
          service={service}
          sort={sort}
          accountId={accountId}
          loadAll={load}
          showAccount={false}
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
    </AccountSection>
  );
}
