import { totalPages } from './client';

/**
 * Server-side pagination contract shared by research-api list endpoints.
 *
 * CONFIRMED (backend source, GET /insights and GET /accounts):
 *   request:  ?limit=<n>&offset=<n>   — limit optional; when omitted the
 *             backend applies its own default page size.
 *   response: { items, total, limit, offset } — `limit` echoes the page
 *             size the backend actually used.
 * NOT in the contract (derived here instead): page number, total pages,
 * allowed page sizes, next/prev links.
 */
export interface PageRequest {
  /** Omit to let the backend choose its default page size. */
  limit?: number;
  offset: number;
}

export interface PageResponse<T> {
  items: T[];
  total: number;
  /** Page size the backend applied (its default when none was sent). */
  limit: number;
  offset: number;
}

/** 1-based page → request. `pageSize` undefined = backend default. */
export function toPageRequest(
  page: number,
  pageSize: number | undefined,
  effectiveSize: number
): PageRequest {
  const offset = Math.max(0, (page - 1) * effectiveSize);
  return pageSize === undefined ? { offset } : { limit: pageSize, offset };
}

/** Pages for `total` rows at `limit` per page (0 when nothing to page). */
export function pageCount(total: number, limit: number): number {
  return totalPages(total, limit);
}

/**
 * Normalizes a paged payload so a shape mismatch never crashes a list:
 * items always an array; total/limit/offset fall back to the request.
 */
export function toPageResponse<T>(
  raw: unknown,
  request: PageRequest
): PageResponse<T> {
  const obj =
    raw !== null && typeof raw === 'object'
      ? (raw as Partial<PageResponse<T>>)
      : {};
  const items = Array.isArray(obj.items) ? obj.items : [];
  const num = (v: unknown, fallback: number) =>
    typeof v === 'number' && Number.isFinite(v) ? v : fallback;
  const limit = num(obj.limit, request.limit ?? Math.max(items.length, 1));
  return {
    items,
    total: num(obj.total, request.offset + items.length),
    limit: limit > 0 ? limit : Math.max(items.length, 1),
    offset: num(obj.offset, request.offset),
  };
}
