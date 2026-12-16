import { ChevronsLeft, ChevronsRight } from 'lucide-react';
import { useId } from 'react';

const BUTTON =
  'rounded-lg border border-gray-200 px-3 py-1 font-medium text-gray-600 outline-hidden hover:bg-gray-50 focus-visible:ring-2 focus-visible:ring-brand-500 disabled:cursor-not-allowed disabled:opacity-50';
const ICON_BUTTON =
  'flex items-center justify-center rounded-lg border border-gray-200 p-1 text-gray-600 outline-hidden hover:bg-gray-50 focus-visible:ring-2 focus-visible:ring-brand-500 disabled:cursor-not-allowed disabled:opacity-50';

export interface PaginationProps {
  page: number;
  totalPages: number;
  total: number;
  rangeStart: number;
  rangeEnd: number;
  /** Plural noun for the summary, e.g. "accounts". */
  noun: string;
  /** Disables navigation while a page request is in flight. */
  busy?: boolean;
  onPageChange: (page: number) => void;
  /** Show First/Last buttons. */
  showFirstLast?: boolean;
  /** Page-size selector — rendered only when both are provided. */
  pageSize?: number | null;
  pageSizeOptions?: readonly number[];
  onPageSizeChange?: (size: number) => void;
}

/**
 * Footer pager: "Showing 21-40 of 60 <noun>" + Previous / Page x of y /
 * Next (the Accounts page design), with optional First/Last and page-size
 * selection. Purely presentational — all paging state lives in the caller
 * (see useServerPagination).
 */
export function Pagination({
  page,
  totalPages,
  total,
  rangeStart,
  rangeEnd,
  noun,
  busy = false,
  onPageChange,
  showFirstLast = false,
  pageSize,
  pageSizeOptions,
  onPageSizeChange,
}: PaginationProps) {
  const sizeId = useId();
  const pageCount = Math.max(1, totalPages);
  const atFirst = page <= 1 || busy;
  const atLast = page >= pageCount || busy;

  // Keep the backend's page size selectable even if it isn't a preset.
  const sizes =
    pageSizeOptions && pageSize && !pageSizeOptions.includes(pageSize)
      ? [...pageSizeOptions, pageSize].sort((a, b) => a - b)
      : pageSizeOptions;

  return (
    <nav
      aria-label={`${noun} pagination`}
      className="flex flex-wrap items-center justify-between gap-2 border-t border-gray-100 px-4 py-2.5 text-xs text-gray-500"
    >
      <span aria-live="polite">
        Showing {rangeStart}-{rangeEnd} of {total.toLocaleString()} {noun}
      </span>
      <div className="flex flex-wrap items-center gap-2">
        {sizes && onPageSizeChange && pageSize != null && (
          <label htmlFor={sizeId} className="flex items-center gap-1.5">
            Rows per page
            <select
              id={sizeId}
              value={pageSize}
              disabled={busy}
              onChange={(e) => onPageSizeChange(Number(e.target.value))}
              className="rounded-lg border border-gray-200 bg-white px-2 py-1 font-medium text-gray-700 outline-hidden focus-visible:ring-2 focus-visible:ring-brand-500 disabled:opacity-50"
            >
              {sizes.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
        )}
        {showFirstLast && (
          <button
            type="button"
            disabled={atFirst}
            onClick={() => onPageChange(1)}
            aria-label="First page"
            title="First page"
            className={ICON_BUTTON}
          >
            <ChevronsLeft size={14} aria-hidden="true" />
          </button>
        )}
        <button
          type="button"
          disabled={atFirst}
          onClick={() => onPageChange(page - 1)}
          className={BUTTON}
        >
          Previous
        </button>
        <span>
          Page {page} of {pageCount}
        </span>
        <button
          type="button"
          disabled={atLast}
          onClick={() => onPageChange(page + 1)}
          className={BUTTON}
        >
          Next
        </button>
        {showFirstLast && (
          <button
            type="button"
            disabled={atLast}
            onClick={() => onPageChange(pageCount)}
            aria-label="Last page"
            title="Last page"
            className={ICON_BUTTON}
          >
            <ChevronsRight size={14} aria-hidden="true" />
          </button>
        )}
      </div>
    </nav>
  );
}
