import { useQuery } from '@tanstack/react-query';
import { useCallback, useState } from 'react';

import type { InsightItem, InsightsService } from '~/api/insights';
import { useAppQueryClient } from '~/utils/useCachedQuery';

import { fetchAllInsights, insightPeriodStart } from './insightFilter';

export interface AllInsights {
  /** null until the first load succeeds. */
  items: InsightItem[] | null;
  loading: boolean;
  error: string | null;
  /**
   * Starts the load on first call and returns the shared promise; after a
   * failure the next call retries.
   */
  load: () => Promise<InsightItem[]>;
}

/**
 * The user's whole insights feed, fetched lazily (only once something asks
 * for it — e.g. the account filter is opened) and cached under
 * ['allInsights', maxDays] for the session, so Home and the Account page's
 * Insights tab share it. `maxDays` limits it to insights sent in the last N
 * days (Home: 30); the window is measured when the load starts.
 */
export function useAllInsights(
  service: InsightsService,
  maxDays?: number
): AllInsights {
  const client = useAppQueryClient();
  const queryKey = ['allInsights', maxDays ?? null];
  const queryFn = useCallback(
    () =>
      fetchAllInsights(
        service,
        maxDays ? insightPeriodStart(maxDays) : undefined
      ),
    [service, maxDays]
  );
  // Nothing is fetched until load() is first called.
  const [requested, setRequested] = useState(false);
  const query = useQuery(
    { queryKey, queryFn, enabled: requested, retry: false },
    client
  );

  const load = useCallback(() => {
    setRequested(true);
    // Shares an in-flight or cached load; a failed one is fetched again.
    return client.fetchQuery({
      queryKey: ['allInsights', maxDays ?? null],
      queryFn,
      retry: false,
    });
  }, [client, maxDays, queryFn]);

  return {
    items: query.data ?? null,
    loading: query.isFetching && !query.data,
    error: query.error
      ? query.error instanceof Error
        ? query.error.message
        : 'Something went wrong.'
      : null,
    load,
  };
}
