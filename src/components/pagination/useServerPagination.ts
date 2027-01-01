import {
  keepPreviousData,
  useQuery,
  type QueryKey,
} from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';

import {
  pageCount,
  toPageRequest,
  type PageRequest,
  type PageResponse,
} from '~/api/pagination';
import { useAppQueryClient } from '~/utils/useCachedQuery';

export interface ServerPagination<T> {
  items: T[];
  /** 1-based current page. */
  page: number;
  /** Page size in effect — the user's choice or the backend's default. */
  pageSize: number | null;
  /** True while the backend's default page size is in use. */
  usingServerPageSize: boolean;
  total: number;
  totalPages: number;
  /** 1-based index range shown, e.g. 21–40 (0–0 when empty). */
  rangeStart: number;
  rangeEnd: number;
  loading: boolean;
  error: string | null;
  setPage: (page: number) => void;
  /** null = back to the backend default. Always returns to page 1. */
  setPageSize: (size: number | null) => void;
  reload: () => void;
}

/**
 * Server-side pagination state shared by paged lists. Fetches exactly one
 * page per request and takes total/limit from the response — never pages
 * over a full client-side dataset.
 *
 * Each page is cached under [...cacheKey, page, pageSize]: going back to a
 * page (or reopening the list) within staleTime shows it at once. The
 * previous page stays on screen while the next one loads (loading = true).
 *
 * `fetchPage` must be memoized by the caller; a new identity (sort/filter
 * changed) resets to page 1. `cacheKey` must change whenever fetchPage's
 * inputs do (it names the list: e.g. ['notes', accountId, search]).
 */
export function useServerPagination<T>(
  fetchPage: (request: PageRequest) => Promise<PageResponse<T>>,
  /** Fixed page size to request; omit to use the backend's default. */
  initialPageSize: number | null = null,
  cacheKey: QueryKey = ['serverPagination']
): ServerPagination<T> {
  const client = useAppQueryClient();
  const [page, setPageState] = useState(1);
  // null = let the backend choose (omit `limit`).
  const [requestedSize, setRequestedSize] = useState<number | null>(
    initialPageSize
  );
  // Last page size the backend reported — needed to compute offsets for
  // page > 1 while still letting the backend own its default.
  const serverLimitRef = useRef<number | null>(null);

  // Query changed (new fetchPage) → back to page 1, synchronously during
  // render so the stale page is never requested.
  const [prevFetch, setPrevFetch] = useState(() => fetchPage);
  if (prevFetch !== fetchPage) {
    setPrevFetch(() => fetchPage);
    setPageState(1);
  }

  const effectiveSize = requestedSize ?? serverLimitRef.current ?? 1;
  const request = toPageRequest(
    page,
    requestedSize ?? undefined,
    effectiveSize
  );
  const query = useQuery(
    {
      queryKey: [...cacheKey, page, requestedSize],
      queryFn: () => fetchPage(request),
      placeholderData: keepPreviousData,
    },
    client
  );

  const response = query.isError ? null : (query.data ?? null);
  const fresh = query.data && !query.isPlaceholderData ? query.data : null;
  useEffect(() => {
    if (!fresh) return;
    if (requestedSize === null) serverLimitRef.current = fresh.limit;
    const lastPage = Math.max(1, pageCount(fresh.total, fresh.limit));
    // Total shrank (or a stale page number) — jump to the last page.
    if (page > lastPage) setPageState(lastPage);
  }, [fresh, page, requestedSize]);

  const setPage = useCallback((next: number) => {
    setPageState(Math.max(1, Math.floor(next)));
  }, []);

  const setPageSize = useCallback((size: number | null) => {
    setRequestedSize(size);
    setPageState(1);
  }, []);

  // Every page of this list: a change (upload, delete) can shift them all.
  const keyRef = useRef(cacheKey);
  keyRef.current = cacheKey;
  const reload = useCallback(() => {
    void client.invalidateQueries({ queryKey: keyRef.current });
  }, [client]);

  const items = response?.items ?? [];
  const total = response?.total ?? 0;
  const limit = response?.limit ?? requestedSize ?? null;
  const totalPages = limit ? pageCount(total, limit) : 0;
  const offset = response?.offset ?? 0;

  return {
    items,
    page,
    pageSize: limit,
    usingServerPageSize: requestedSize === null,
    total,
    totalPages,
    rangeStart: items.length === 0 ? 0 : offset + 1,
    rangeEnd: offset + items.length,
    loading: query.isPending || query.isPlaceholderData,
    error: query.error
      ? query.error instanceof Error
        ? query.error.message
        : 'Something went wrong.'
      : null,
    setPage,
    setPageSize,
    reload,
  };
}
