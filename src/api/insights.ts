import { request } from './client';
import { fetchInsightDeepDiveQuery } from './deepDive';
import {
  toPageResponse,
  type PageRequest,
  type PageResponse,
} from './pagination';

// Home page "Insights" feed: notifications already sent to the signed-in
// user (research-api, acc_int.user role — the backend scopes rows to the
// caller via the JWT, so no user id is sent).

// GET /insights/{insight_id} and each row of GET /insights.
export interface InsightItem {
  id: number;
  account_id: string;
  hospital_name: string;
  has_logo: boolean;
  /** The signal's category (catalog title) — not a per-event headline. */
  signal_title: string;
  /** Short per-event title; null for older rows. Fall back to signal_title. */
  headline: string | null;
  /** Full generated text as sent. */
  message: string;
  /**
   * "How this affects Philips / what Philips should do", citations intact.
   * Optional: null/absent for rows generated before the field existed.
   */
  implication?: string | null;
  /**
   * Citation url -> source-category label (e.g. "CRM: account plan",
   * "External research: …", "Seismic"). Empty/absent for older rows.
   */
  citation_sources?: Record<string, string>;
  /** The prompt that generated this signal; the backend's Deep dive uses it. */
  signal_prompt?: string | null;
  /** ISO datetime. */
  sent_at: string;
}

// GET /insights -> numbered page, same envelope as /accounts.
export type InsightsPage = PageResponse<InsightItem>;

export type InsightSort = 'desc' | 'asc';

/** Backend caps `limit` at 500 (Query(le=500)); its default is 100. */
export const INSIGHTS_MAX_LIMIT = 500;

/** Display title: the per-event headline, else the signal's category. */
export function insightTitle(
  item: Pick<InsightItem, 'headline' | 'signal_title'>
) {
  return item.headline?.trim() || item.signal_title;
}

export type InsightsListArgs = PageRequest & { sort: InsightSort };

/** Service shape consumed by the Home page (see ./homeServices.ts). */
export interface InsightsService {
  /** Pass no `limit` to use the backend's default page size. */
  list(args: InsightsListArgs): Promise<InsightsPage>;
  get(insightId: number): Promise<InsightItem>;
  /** The question a Deep dive sends to chat, built by the backend. */
  deepDiveQuery(insightId: number): Promise<string>;
  /** Largest page size this endpoint accepts. */
  maxLimit: number;
}

export const insightsApi: InsightsService = {
  maxLimit: INSIGHTS_MAX_LIMIT,
  list: async ({ limit, offset, sort }) => {
    const req: PageRequest = {
      offset,
      limit:
        limit === undefined ? undefined : Math.min(limit, INSIGHTS_MAX_LIMIT),
    };
    const raw = await request<unknown>('get', '/insights', {
      // undefined params are dropped by axios → backend default applies.
      limit: req.limit,
      offset: req.offset,
      sort,
    });
    return toPageResponse<InsightItem>(raw, req);
  },
  // 404 (ApiError.status) when the insight doesn't exist or isn't the
  // caller's.
  get: (insightId: number) =>
    request<InsightItem>('get', `/insights/${encodeURIComponent(insightId)}`),
  deepDiveQuery: fetchInsightDeepDiveQuery,
};
