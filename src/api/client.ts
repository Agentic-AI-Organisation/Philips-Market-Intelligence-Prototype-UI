import { axiosInstance, isAPIError } from '~/utils/apiClient';

// Turns a raw schema slug (e.g. "organizational_profile") into a display
// label ("Organizational Profile") — used for both requirement groups and
// sub-topics, since neither is hardcoded in the UI; both come from the
// backend as raw keys (see api.groups() / api.groupTopics()).
export function humanize(key: string): string {
  return key.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

// GET /research-areas -> research_group_id (for referencing) + name (raw
// schema slug — humanize() it for display). NOT hardcoded — see
// scheduler.list_groups() on the backend.
export interface ResearchGroup {
  research_group_id: string;
  name: string;
}

// React Query cache key for api.groups() — global, static reference data
// (same for every account), so it's both cacheable across every
// ResearchInsights visit this session and safe to prefetch in the
// background right after login (see main.tsx).
export const RESEARCH_GROUPS_QUERY_KEY = ['researchGroups'] as const;

// React Query cache key for every account the user can see (GET /accounts,
// all pages) — shared app-wide (ClientContext, the Settings filters), so the
// full list is fetched once.
export const ALL_CLIENTS_QUERY_KEY = ['allClients'] as const;

// fetchAllClients always resolves to an array (never the raw page envelope),
// so list consumers can't hit `find/map of undefined`.
export async function fetchAllClientsList(): Promise<ClientSummary[]> {
  const list = await api.fetchAllClients();
  return Array.isArray(list) ? list : [];
}

// React Query cache key for api.clientDetail(accountId) — read by the
// Account page header and its access check alike.
export function clientDetailQueryKey(accountId: string) {
  return ['clientDetail', accountId] as const;
}

export interface RunState {
  last_run_timestamp: string | null;
  last_run_status: string | null;
}

export interface GroupOutputEntry {
  data: Record<string, unknown>;
  generated_at: string | null;
}

export interface ActiveSignal {
  text: string;
  date: string | null;
  topic?: string | null;
  title?: string | null;
}

export interface GroupSummaryEntry {
  summary: string;
  active_signals: ActiveSignal[];
  generated_at: string | null;
}

// POST /accounts/{account_id}/research/{research_area_id} -> 202, the research
// itself keeps running in the background. Poll
// GET /accounts/{account_id}/research/{research_area_id}/status to find out
// when it finishes.
export interface TriggerRunResult {
  run_id: string;
  status: string;
  already_running: boolean;
}

export interface ClientLocation {
  city?: string | null;
  region?: string | null;
  country?: string | null;
}

// GET /accounts -> account_id (for referencing) + hospital_name (for display)
export interface ClientSummary {
  account_id: string;
  hospital_name: string;
  location: ClientLocation;
  website?: string | null;
  has_logo?: boolean;
  /** How this account got into the caller's view — 'territory', 'all',
   * 'additional', or null for an admin's implicit default (no particular
   * source). See the Accounts page's per-row source badge. */
  source?: string | null;
}

// GET /accounts -> numbered page of accounts. `search` filters hospital
// name server-side (ILIKE), so it matches across all pages — note it does
// NOT match account_id.
export interface AccountsPage {
  items: ClientSummary[];
  total: number;
  limit: number;
  offset: number;
}

/**
 * Normalizes a /accounts payload to a plain list. The endpoint returns a
 * page envelope `{items, total, limit, offset}` — a bare array is also
 * accepted so a shape mismatch can never crash list consumers
 * (`clients.find is not a function`). Anything else yields [].
 */
export function toClientList(data: unknown): ClientSummary[] {
  if (Array.isArray(data)) return data as ClientSummary[];
  if (
    data !== null &&
    typeof data === 'object' &&
    Array.isArray((data as { items?: unknown }).items)
  ) {
    return (data as AccountsPage).items;
  }
  return [];
}

/** Page count for `total` rows at `limit` per page (0 when limit is invalid). */
export function totalPages(total: number, limit: number): number {
  if (!Number.isFinite(total) || total < 0 || !(limit > 0)) return 0;
  return Math.ceil(total / limit);
}

// GET /accounts/{account_id} -> account identity for the header card
export interface ClientDetail {
  account_id: string;
  hospital_name: string;
  location: ClientLocation;
  website?: string | null;
  has_logo?: boolean;
}

// Chat API types
export interface ChatRequest {
  account_id: string;
  query: string;
  user_id: string;
  session_id: string;
  chat_id: string;
}

export interface ChatCitation {
  /** null for document citations (they open through the API). */
  url: string | null;
  date: string;
  source: string;
}

export interface ChatSource {
  index: number;
  title: string;
  citations: ChatCitation[];
  /** Set for sources that link out (e.g. Seismic documents); null otherwise. */
  url?: string | null;
  research_group: string;
  sub_requirement: string;
  recency: string;
  /** "external", "seismic", "internal", "notes" or "documents" (older
   * answers may omit it). */
  source_type?: string | null;
  /** Internal CRM / account-plan sources: which kinds of data, e.g.
   * ["Opportunities", "Contacts"]. Absent for every other source. */
  data_kinds?: string[] | null;
  /** Notes sources: which note, on which account, last edited when. */
  note_id?: string | null;
  account_id?: string | null;
  edited_at?: string | null;
  /** Documents sources: which document (GET /documents/{id}/content). */
  document_id?: string | null;
  /** Documents sources: account document, organization document or chat
   * attachment. */
  scope?: 'account' | 'organization' | 'chat' | null;
  /** Documents sources: where in the file, when known. */
  page_from?: number | null;
  page_to?: number | null;
  section?: string | null;
}

export interface ChatResponse {
  answer: string;
  sources: ChatSource[];
}

export interface ChatHistoryMessage {
  role: 'user' | 'assistant';
  content: string;
  metadata?: Record<string, unknown> | null;
  created_at: string;
  /** completed | error | stopped | timeout; missing on older servers. */
  status?: string;
  error_code?: string | null;
}

export interface ChatHistoryResponse {
  chat_id: string | null;
  /** A question in this chat is still being answered. */
  pending?: boolean;
  messages: ChatHistoryMessage[];
}

export interface ChatHistoryArchiveResponse {
  chat_id: string;
}

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    /** The backend's error_code (e.g. 4042), when the body carried one. */
    public code: number | null = null
  ) {
    super(message);
  }
}

/**
 * research-api's AccountNotFound error_code. Every account-scoped endpoint
 * returns it (status 404) both for an account that doesn't exist and for
 * one outside the caller's territory. The backend never says which.
 */
export const ACCOUNT_NOT_FOUND_CODE = 4042;

/**
 * True when `error` says the account itself isn't available: a 404 with
 * AccountNotFound's code. Other 404s (a note, a research output not
 * generated yet…) don't count. Works for ApiError and NoteApiError alike.
 */
export function isAccountNotFound(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const { status, code } = error as { status?: unknown; code?: unknown };
  return status === 404 && code === ACCOUNT_NOT_FOUND_CODE;
}

/** error_code from a research-api error body, if it has one. */
export function errorCodeOf(body: unknown): number | null {
  const code = (body as { error_code?: unknown } | null | undefined)
    ?.error_code;
  return typeof code === 'number' ? code : null;
}

export async function request<T>(
  method: 'get' | 'post',
  path: string,
  params?: Record<string, string | number | undefined>,
  /** JSON request body (POST). */
  data?: unknown
): Promise<T> {
  try {
    const response = await axiosInstance.request<T>({
      method,
      url: path,
      params,
      data,
    });
    return response.data;
  } catch (error) {
    if (isAPIError(error)) {
      const data = error.response?.data as
        | {
            detail?: unknown;
            message?: unknown;
            error_desc?: unknown;
            error_description?: unknown;
            error?: unknown;
          }
        | undefined;
      let detail: string | undefined;
      if (typeof data?.error_desc === 'string' && data.error_desc.trim()) {
        detail = data.error_desc;
      } else if (
        typeof data?.error_description === 'string' &&
        data.error_description.trim()
      ) {
        detail = data.error_description;
      } else if (typeof data?.message === 'string' && data.message.trim()) {
        detail = data.message;
      } else if (typeof data?.detail === 'string' && data.detail.trim()) {
        detail = data.detail;
      } else if (typeof data?.error === 'string' && data.error.trim()) {
        detail = data.error;
      } else if (Array.isArray(data?.detail) && data.detail.length > 0) {
        detail = data.detail
          .map((d: { msg?: string }) => d.msg || JSON.stringify(d))
          .join(', ');
      }
      throw new ApiError(
        error.response?.status ?? 0,
        detail || error.message,
        errorCodeOf(data)
      );
    }
    throw error;
  }
}

// The Accounts page's "Sort" control — name_asc/name_desc, else the
// long-standing recency default (undefined/omitted).
export type AccountSort = 'name_asc' | 'name_desc';

export const api = {
  health: () => request<{ status: string }>('get', '/health'),
  // One numbered page of accounts (server-ordered by id). `search` filters
  // hospital name server-side across the full account base. sort/source are
  // the "Sort"/"All Sources" controls — undefined means the long-standing
  // defaults (recency, every source). The payload is normalized so callers
  // always see a valid page, never a shape mismatch.
  accountsPage: async (args: {
    limit: number;
    offset: number;
    search?: string;
    sort?: AccountSort;
    source?: string;
  }): Promise<AccountsPage> => {
    const raw = await request<unknown>('get', '/accounts', {
      limit: args.limit,
      offset: args.offset,
      search: args.search || undefined,
      sort: args.sort,
      source: args.source,
    });
    const items = toClientList(raw);
    const total =
      raw !== null &&
      typeof raw === 'object' &&
      typeof (raw as { total?: unknown }).total === 'number'
        ? (raw as AccountsPage).total
        : items.length;
    return { items, total, limit: args.limit, offset: args.offset };
  },
  // Full account list for name lookups, paged through limit=500 at a time.
  // Always resolves to an array — never the raw page envelope.
  fetchAllClients: async (search?: string): Promise<ClientSummary[]> => {
    const all: ClientSummary[] = [];
    const limit = 500;
    let offset = 0;
    for (let guard = 0; guard < 50; guard++) {
      const raw = await request<unknown>('get', '/accounts', {
        limit,
        offset,
        search: search || undefined,
      });
      const items = toClientList(raw);
      all.push(...items);
      const total =
        raw !== null &&
        typeof raw === 'object' &&
        typeof (raw as { total?: unknown }).total === 'number'
          ? (raw as AccountsPage).total
          : all.length;
      if (items.length < limit || all.length >= total) break;
      offset += limit;
    }
    return all;
  },
  accountLogo: async (accountId: string): Promise<Blob> => {
    const response = await axiosInstance.get<Blob>(
      `/accounts/${encodeURIComponent(accountId)}/logo`,
      { responseType: 'blob' }
    );
    return response.data;
  },
  clientDetail: (accountId: string) =>
    request<ClientDetail>('get', `/accounts/${encodeURIComponent(accountId)}`),
  groups: () => request<ResearchGroup[]>('get', '/research-areas'),
  groupStatus: (accountId: string, researchAreaId: string) =>
    request<RunState>(
      'get',
      `/accounts/${encodeURIComponent(accountId)}/research/${encodeURIComponent(researchAreaId)}/status`
    ),
  groupOutput: (accountId: string, researchAreaId: string) =>
    request<GroupOutputEntry>(
      'get',
      `/accounts/${encodeURIComponent(accountId)}/research/${encodeURIComponent(researchAreaId)}`
    ),
  groupSummary: (accountId: string, researchAreaId: string) =>
    request<GroupSummaryEntry>(
      'get',
      `/accounts/${encodeURIComponent(accountId)}/research/${encodeURIComponent(researchAreaId)}/summary`
    ),
  runGroupForClient: (researchAreaId: string, accountId: string) =>
    request<TriggerRunResult>(
      'post',
      `/accounts/${encodeURIComponent(accountId)}/research/${encodeURIComponent(researchAreaId)}`
    ),
};
