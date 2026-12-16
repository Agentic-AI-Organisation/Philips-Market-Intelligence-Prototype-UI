import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

import { Pagination } from '~/components/pagination/Pagination';
import type { ServerPagination } from '~/components/pagination/useServerPagination';

interface PagedListViewProps<T> {
  list: ServerPagination<T>;
  /** Plural noun for messages, e.g. "insights". */
  noun: string;
  emptyIcon: LucideIcon;
  emptyTitle: string;
  emptyText: string;
  renderItem: (item: T) => ReactNode;
  getKey: (item: T) => string | number;
  /** Replaces the skeleton rows while loading (e.g. a centered loader). */
  loadingView?: ReactNode;
}

/**
 * Loading / error+retry / empty / one server page + pagination footer —
 * shared by the Home tabs. Page size is the backend's default (no
 * "Rows per page" picker on Home).
 */
export function PagedListView<T>({
  list,
  noun,
  emptyIcon: EmptyIcon,
  emptyTitle,
  emptyText,
  renderItem,
  getKey,
  loadingView,
}: PagedListViewProps<T>) {
  const footer = list.total > 0 && (
    <Pagination
      page={list.page}
      totalPages={list.totalPages}
      total={list.total}
      rangeStart={list.rangeStart}
      rangeEnd={list.rangeEnd}
      noun={noun}
      busy={list.loading}
      onPageChange={list.setPage}
      showFirstLast
    />
  );

  if (list.loading && loadingView) return <>{loadingView}</>;

  if (list.loading) {
    return (
      <div aria-busy="true">
        <div className="flex flex-col gap-3 p-5">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="h-12 animate-pulse rounded bg-gray-100" />
          ))}
        </div>
        {footer}
      </div>
    );
  }

  if (list.error) {
    return (
      <div className="flex flex-col items-center gap-3 px-6 py-12 text-center">
        <p role="alert" className="text-sm text-red-700">
          Couldn&apos;t load {noun}. {list.error}
        </p>
        <button
          type="button"
          onClick={list.reload}
          className="rounded-lg border border-gray-200 px-3 py-1.5 text-sm font-medium text-gray-700 outline-hidden hover:bg-gray-50 focus-visible:ring-2 focus-visible:ring-brand-500"
        >
          Try again
        </button>
      </div>
    );
  }

  if (list.items.length === 0) {
    return (
      <div className="flex flex-col items-center gap-3 px-6 py-14 text-center">
        <span className="flex h-10 w-10 items-center justify-center rounded-full bg-gray-100 text-gray-500">
          <EmptyIcon size={20} aria-hidden="true" />
        </span>
        <p className="text-sm font-medium text-gray-900">{emptyTitle}</p>
        <p className="text-sm text-gray-500">{emptyText}</p>
      </div>
    );
  }

  return (
    <>
      <ul className="rise-in-stagger divide-y divide-gray-100">
        {list.items.map((item) => (
          <li key={getKey(item)}>{renderItem(item)}</li>
        ))}
      </ul>
      {footer}
    </>
  );
}
