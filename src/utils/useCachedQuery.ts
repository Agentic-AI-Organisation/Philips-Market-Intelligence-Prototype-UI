import {
  QueryClientContext,
  useQuery,
  type QueryKey,
} from '@tanstack/react-query';
import { useCallback, useContext, useRef } from 'react';

import { queryClient as appQueryClient } from '~/queryClient';

/**
 * The QueryClient from the nearest QueryClientProvider, or the app's shared
 * one when there is none (a component rendered on its own, e.g. in a unit
 * test). In the app both are the same client (App.tsx provides it).
 */
export function useAppQueryClient() {
  return useContext(QueryClientContext) ?? appQueryClient;
}

type Updater<T> = T | undefined | ((prev: T | undefined) => T | undefined);

export interface CachedQuery<T> {
  /** undefined until the first load succeeds. */
  data: T | undefined;
  /** Writes into the cache, like a useState setter (saves, deletes). */
  setData: (update: Updater<T>) => void;
  /** True only while nothing is loaded yet (not on background refetches). */
  loading: boolean;
  error: string | null;
  /** Marks the data stale and reads it again in the background. */
  reload: () => void;
}

/**
 * useState + useEffect-fetch, backed by the React Query cache: the same
 * data, setter, loading, error and reload a screen had before, but a
 * revisit within staleTime shows the cached copy at once, and every screen
 * using the same `queryKey` shares one copy (a save on one updates all).
 */
export function useCachedQuery<T>({
  queryKey,
  queryFn,
  enabled = true,
  staleTime,
  errorMessage = defaultErrorMessage,
}: {
  queryKey: QueryKey;
  queryFn: () => Promise<T>;
  enabled?: boolean;
  /** Overrides the app default (5 min); 0 = re-read on every visit, while
   * still showing the cached copy meanwhile. */
  staleTime?: number;
  errorMessage?: (error: unknown) => string;
}): CachedQuery<T> {
  const client = useAppQueryClient();
  const query = useQuery({ queryKey, queryFn, enabled, staleTime }, client);
  // Latest key for the stable callbacks below.
  const keyRef = useRef(queryKey);
  keyRef.current = queryKey;

  const setData = useCallback(
    (update: Updater<T>) => {
      client.setQueryData<T>(keyRef.current, (prev) =>
        typeof update === 'function'
          ? (update as (p: T | undefined) => T | undefined)(prev)
          : update
      );
    },
    [client]
  );
  const reload = useCallback(() => {
    void client.invalidateQueries({ queryKey: keyRef.current });
  }, [client]);

  return {
    data: query.data,
    setData,
    loading: enabled && query.isPending,
    error: query.error ? errorMessage(query.error) : null,
    reload,
  };
}

function defaultErrorMessage(error: unknown): string {
  return error instanceof Error && error.message
    ? error.message
    : 'Something went wrong.';
}
