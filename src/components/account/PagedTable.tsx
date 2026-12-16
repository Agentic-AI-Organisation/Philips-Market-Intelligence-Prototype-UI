import { Info, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

import { CenteredLoading } from '~/components/CenteredLoading';
import type { ListView } from '~/components/listControls/ListControls';
import { Pagination } from '~/components/pagination/Pagination';
import type { ServerPagination } from '~/components/pagination/useServerPagination';

/** Multiples of 2 and 3, so the card grid's rows always fill. */
export const PAGE_SIZE_OPTIONS = [12, 24, 48] as const;

/**
 * One page of a list as a card grid or a table, with the shared loading /
 * error + retry / empty / no-match states and the pagination footer (Rows
 * per page, First / Previous / Next / Last). Used by the Account page's
 * Contacts and Opportunities tabs.
 */
export function PagedTable<T>({
  list,
  noun,
  view = 'table',
  minWidthClass = 'min-w-[760px]',
  head,
  renderRow,
  renderCard,
  filtered,
  onClearFilters,
  emptyIcon,
  emptyTitle,
  emptyText,
}: {
  list: ServerPagination<T>;
  /** Plural noun for messages, e.g. "contacts". */
  noun: string;
  view?: ListView;
  minWidthClass?: string;
  /** Table view: the <tr> of header cells. */
  head: ReactNode;
  /** Table view: one <tr> per item (keyed by the caller); index is within the page. */
  renderRow: (item: T, index: number) => ReactNode;
  /** Card view: one card per item (keyed by the caller). */
  renderCard?: (item: T, index: number) => ReactNode;
  /** A search or filter is applied (changes the empty-state copy). */
  filtered: boolean;
  onClearFilters: () => void;
  emptyIcon: LucideIcon;
  emptyTitle: string;
  emptyText: string;
}) {
  const cards = view === 'cards' && renderCard !== undefined;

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

  const firstLoad = list.loading && list.items.length === 0;
  if (firstLoad) return <CenteredLoading label={`Loading ${noun}…`} />;

  if (list.items.length === 0) {
    return filtered ? (
      <div className="flex flex-col items-center gap-2 py-12 text-center text-sm text-gray-500">
        <Info size={18} className="text-gray-400" aria-hidden="true" />
        No {noun} match these filters.
        <button
          type="button"
          onClick={onClearFilters}
          className="font-medium text-brand-700 hover:underline"
        >
          Clear filters
        </button>
      </div>
    ) : (
      <EmptyPanel icon={emptyIcon} title={emptyTitle} text={emptyText} />
    );
  }

  const pagination = (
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
      pageSize={list.pageSize}
      pageSizeOptions={PAGE_SIZE_OPTIONS}
      onPageSizeChange={list.setPageSize}
    />
  );
  // Keeps the previous page visible (dimmed) while the next loads.
  const dim = list.loading ? 'opacity-60' : '';

  if (cards) {
    return (
      <div className="space-y-4">
        <ul
          aria-busy={list.loading}
          aria-label={noun}
          className={`rise-in-stagger grid grid-cols-1 gap-4 transition-opacity md:grid-cols-2 xl:grid-cols-3 ${dim}`}
        >
          {list.items.map((item, index) => renderCard(item, index))}
        </ul>
        <div className="overflow-hidden rounded-xl border border-gray-200 bg-white [&>nav]:border-t-0">
          {pagination}
        </div>
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-xl border border-gray-200">
      <div
        aria-busy={list.loading}
        className={`overflow-x-auto transition-opacity ${dim}`}
      >
        <table className={`w-full ${minWidthClass} text-left text-sm`}>
          <thead className="bg-gray-50 text-xs font-medium text-gray-500">
            {head}
          </thead>
          <tbody className="rise-in-stagger divide-y divide-gray-100 bg-white">
            {list.items.map((item, index) => renderRow(item, index))}
          </tbody>
        </table>
      </div>
      {pagination}
    </div>
  );
}

function EmptyPanel({
  icon: Icon,
  title,
  text,
}: {
  icon: LucideIcon;
  title: string;
  text: string;
}) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-gray-200 px-6 py-14 text-center">
      <span className="flex h-11 w-11 items-center justify-center rounded-full bg-brand-50 text-brand-600">
        <Icon size={20} aria-hidden="true" />
      </span>
      <h3 className="text-sm font-semibold text-gray-900">{title}</h3>
      <p className="max-w-md text-sm text-gray-500">{text}</p>
    </div>
  );
}
