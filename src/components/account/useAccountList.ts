import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { pageCount } from '~/api/pagination';
import { useAccountNotFoundReporter } from '~/components/account/accountAccess';
import type { ServerPagination } from '~/components/pagination/useServerPagination';

export interface AccountList<T> extends ServerPagination<T> {
  /** Every row the endpoint returned (null until the first load succeeds). */
  all: T[] | null;
  /** Rows after search / filters, before paging. */
  matching: number;
}

/**
 * For endpoints that return an account's whole list in one response (GET
 * /accounts/{id}/contacts, /opportunities): loads it once, then searches,
 * filters, sorts and pages it in the browser. Returns the same shape as
 * useServerPagination so PagedTable renders both alike.
 *
 * `load` and `select` must be memoized: a new `load` refetches; a new
 * `select` (search / filter / sort changed) returns to page 1.
 */
export function useAccountList<T>(
  load: () => Promise<T[]>,
  select: (rows: T[]) => T[],
  initialPageSize: number
): AccountList<T> {
  const [all, setAll] = useState<T[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [page, setPageState] = useState(1);
  const [pageSize, setPageSizeState] = useState(initialPageSize);
  const requestIdRef = useRef(0);
  const reportAccountNotFound = useAccountNotFoundReporter();
  const reportRef = useRef(reportAccountNotFound);
  reportRef.current = reportAccountNotFound;

  useEffect(() => {
    const requestId = ++requestIdRef.current;
    setLoading(true);
    setError(null);
    load()
      .then((rows) => {
        if (requestId !== requestIdRef.current) return;
        setAll(rows);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (requestId !== requestIdRef.current) return;
        setAll(null);
        // The account itself is gone: the Account page says so instead.
        if (reportRef.current(err)) return;
        setError(err instanceof Error ? err.message : 'Something went wrong.');
        setLoading(false);
      });
  }, [load, reloadKey]);

  // Search / filter / sort changed → page 1 (during render, like
  // useServerPagination, so a stale page never shows).
  const [prevSelect, setPrevSelect] = useState(() => select);
  if (prevSelect !== select) {
    setPrevSelect(() => select);
    setPageState(1);
  }

  const rows = useMemo(() => (all ? select(all) : []), [all, select]);
  const totalPages = pageCount(rows.length, pageSize);
  const current = Math.min(page, Math.max(1, totalPages));
  const offset = (current - 1) * pageSize;
  const items = rows.slice(offset, offset + pageSize);

  const setPage = useCallback((next: number) => {
    setPageState(Math.max(1, Math.floor(next)));
  }, []);
  const setPageSize = useCallback(
    (size: number | null) => {
      setPageSizeState(size ?? initialPageSize);
      setPageState(1);
    },
    [initialPageSize]
  );
  const reload = useCallback(() => setReloadKey((k) => k + 1), []);

  return {
    all,
    matching: rows.length,
    items,
    page: current,
    pageSize,
    usingServerPageSize: false,
    total: rows.length,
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
