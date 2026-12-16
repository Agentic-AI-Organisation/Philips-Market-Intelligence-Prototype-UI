import { useCallback, useEffect, useRef, useState } from 'react';

import type { InsightItem, InsightsService } from '~/api/insights';

import { fetchAllInsights } from './insightFilter';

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
 * for it — e.g. the account filter is opened) and cached for the page.
 */
export function useAllInsights(service: InsightsService): AllInsights {
  const promiseRef = useRef<Promise<InsightItem[]> | null>(null);
  const [items, setItems] = useState<InsightItem[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // A different service (tests / mock toggle) must not reuse the cache.
  useEffect(() => {
    return () => {
      promiseRef.current = null;
    };
  }, [service]);

  const load = useCallback(() => {
    if (promiseRef.current) return promiseRef.current;
    setLoading(true);
    setError(null);
    const promise = fetchAllInsights(service);
    promiseRef.current = promise;
    promise.then(
      (all) => {
        if (promiseRef.current !== promise) return;
        setItems(all);
        setLoading(false);
      },
      (err: unknown) => {
        if (promiseRef.current !== promise) return;
        promiseRef.current = null; // next load() retries
        setError(err instanceof Error ? err.message : 'Something went wrong.');
        setLoading(false);
      }
    );
    return promise;
  }, [service]);

  return { items, loading, error, load };
}
