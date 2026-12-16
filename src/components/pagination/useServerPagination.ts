import { useCallback, useEffect, useRef, useState } from 'react';

import {
  pageCount,
  toPageRequest,
  type PageRequest,
  type PageResponse,
} from '~/api/pagination';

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
 * `fetchPage` must be memoized by the caller; a new identity (sort/filter
 * changed) resets to page 1. Latest request wins: slow responses for an
 * earlier page/query are dropped.
 */
export function useServerPagination<T>(
  fetchPage: (request: PageRequest) => Promise<PageResponse<T>>,
  /** Fixed page size to request; omit to use the backend's default. */
  initialPageSize: number | null = null
): ServerPagination<T> {
  const [page, setPageState] = useState(1);
  // null = let the backend choose (omit `limit`).
  const [requestedSize, setRequestedSize] = useState<number | null>(
    initialPageSize
  );
  const [response, setResponse] = useState<PageResponse<T> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const requestIdRef = useRef(0);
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

  useEffect(() => {
    const requestId = ++requestIdRef.current;
    const effectiveSize = requestedSize ?? serverLimitRef.current ?? 1;
    const request = toPageRequest(
      page,
      requestedSize ?? undefined,
      effectiveSize
    );
    setLoading(true);
    setError(null);
    fetchPage(request)
      .then((res) => {
        if (requestId !== requestIdRef.current) return;
        if (requestedSize === null) serverLimitRef.current = res.limit;
        const lastPage = Math.max(1, pageCount(res.total, res.limit));
        if (page > lastPage) {
          // Total shrank (or a stale page number) — jump to the last page;
          // this response is discarded and the effect refetches.
          setPageState(lastPage);
          return;
        }
        setResponse(res);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (requestId !== requestIdRef.current) return;
        setResponse(null);
        setError(err instanceof Error ? err.message : 'Something went wrong.');
        setLoading(false);
      });
  }, [fetchPage, page, requestedSize, reloadKey]);

  const setPage = useCallback((next: number) => {
    setPageState(Math.max(1, Math.floor(next)));
  }, []);

  const setPageSize = useCallback((size: number | null) => {
    setRequestedSize(size);
    setPageState(1);
  }, []);

  const reload = useCallback(() => setReloadKey((k) => k + 1), []);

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
    loading,
    error,
    setPage,
    setPageSize,
    reload,
  };
}
