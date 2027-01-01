import { useQuery, type QueryKey } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { isAccountNotFound } from '~/api/client';
import { pageCount } from '~/api/pagination';
import { useAccountNotFoundReporter } from '~/components/account/accountAccess';
import type { ServerPagination } from '~/components/pagination/useServerPagination';
import { useAppQueryClient } from '~/utils/useCachedQuery';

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
 * `load` and `select` must be memoized: a new `select` (search / filter /
 * sort changed) returns to page 1. The whole list is cached under
 * `cacheKey` (e.g. ['contacts', accountId]), so reopening the tab within
 * staleTime shows it at once; `cacheKey` must change whenever `load`'s
 * inputs do.
 */
export function useAccountList<T>(
  load: () => Promise<T[]>,
  select: (rows: T[]) => T[],
  initialPageSize: number,
  cacheKey: QueryKey
): AccountList<T> {
  const client = useAppQueryClient();
  const query = useQuery({ queryKey: cacheKey, queryFn: load }, client);
  const [page, setPageState] = useState(1);
  const [pageSize, setPageSizeState] = useState(initialPageSize);
  const reportAccountNotFound = useAccountNotFoundReporter();
  const reportRef = useRef(reportAccountNotFound);
  reportRef.current = reportAccountNotFound;

  // The account itself is gone: the Account page says so instead (reported
  // from an effect — it updates the Account page's state); meanwhile this
  // list keeps loading rather than flashing its own error.
  const accountGone = isAccountNotFound(query.error);
  useEffect(() => {
    if (query.error) reportRef.current(query.error);
  }, [query.error]);
  const all = query.data ?? null;
  const loading = query.isPending || accountGone;
  const error =
    query.error && !accountGone
      ? query.error instanceof Error
        ? query.error.message
        : 'Something went wrong.'
      : null;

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
  const { refetch } = query;
  const reload = useCallback(() => {
    void refetch();
  }, [refetch]);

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
