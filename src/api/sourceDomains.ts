import { axiosInstance, isAPIError } from '~/utils/apiClient';

import { ApiError, errorCodeOf } from './client';

// Research source domains on research-api (admin only: acc_int.admin).
// Websites the research agent searches first for one account and one
// research area, on top of its open-web search. Read fresh on every
// research run, so a change applies from the next run.
// Backend: app/routers/external_research/source_domains.py.

/** One Research_source_domains row (every response). */
export interface SourceDomain {
  id: number;
  account_id: string;
  research_group_id: string;
  /** Bare, lower-case domain, e.g. "hmenews.com". Can't be edited. */
  domain: string;
  notes: string | null;
  /** Only active domains are used by the research agent. */
  active: boolean;
  created_at: string;
  updated_at: string;
}

export interface CreateSourceDomainPayload {
  account_id: string;
  research_group_id: string;
  domain: string;
  notes?: string | null;
  /** Defaults to true on the server. */
  active?: boolean;
}

/** Only the fields sent change. `notes: null` clears the note. */
export interface UpdateSourceDomainPayload {
  notes?: string | null;
  active?: boolean;
}

/** The research agent uses at most this many active domains per account
 * and research area; the API refuses to activate more (409, 4098). */
export const MAX_ACTIVE_SOURCE_DOMAINS = 20;

/** Same rule as the backend's SourceDomainCreateRequest: a bare domain, no
 * scheme, path, port or spaces. Test the trimmed, lower-cased value. */
export const BARE_DOMAIN_RE = /^[a-z0-9.-]+\.[a-z]{2,}$/;

/** What the API stores for what the user typed: trimmed and lower-cased. */
export function normaliseDomain(input: string): string {
  return input.trim().toLowerCase();
}

/** research-api error codes this screen reacts to. */
export const SOURCE_DOMAIN_ERRORS = {
  ACCOUNT_NOT_FOUND: 4042,
  RESEARCH_AREA_NOT_FOUND: 4043,
  NOT_FOUND: 4063,
  EXISTS: 4097,
  LIMIT_EXCEEDED: 4098,
} as const;

type Method = 'get' | 'post' | 'patch' | 'delete';

async function req<T>(
  method: Method,
  url: string,
  options: { data?: unknown; params?: Record<string, string> } = {}
): Promise<T> {
  try {
    const response = await axiosInstance.request<T>({
      method,
      url,
      ...options,
    });
    return response.data;
  } catch (error) {
    if (isAPIError(error)) {
      // Service errors: { error_code, error_desc, correlation_id } —
      // error_desc is written for people. Validation (422): FastAPI's
      // { detail: [{ msg }] }.
      const body = error.response?.data as
        | { error_desc?: unknown; detail?: unknown; message?: unknown }
        | undefined;
      let detail: string | undefined;
      if (typeof body?.error_desc === 'string' && body.error_desc.trim()) {
        detail = body.error_desc.trim();
      } else if (typeof body?.detail === 'string' && body.detail.trim()) {
        detail = body.detail.trim();
      } else if (Array.isArray(body?.detail) && body.detail.length > 0) {
        detail = body.detail
          .map((d: { msg?: string }) => d.msg || JSON.stringify(d))
          .join(', ');
      } else if (typeof body?.message === 'string' && body.message.trim()) {
        detail = body.message.trim();
      }
      throw new ApiError(
        error.response?.status ?? 0,
        detail || error.message,
        errorCodeOf(body)
      );
    }
    throw error;
  }
}

export const sourceDomainsApi = {
  // GET /research-source-domains?account_id=…[&research_group_id=…] —
  // sorted by research area, then domain. Unknown account: [].
  list: async (
    accountId: string,
    researchGroupId?: string
  ): Promise<SourceDomain[]> => {
    const data = await req<SourceDomain[]>('get', '/research-source-domains', {
      params: {
        account_id: accountId,
        ...(researchGroupId ? { research_group_id: researchGroupId } : {}),
      },
    });
    return Array.isArray(data) ? data : [];
  },

  // POST /research-source-domains — 201. 404 (4042/4043) unknown account or
  // area, 409 (4097) duplicate, 409 (4098) active limit reached.
  create: (payload: CreateSourceDomainPayload) =>
    req<SourceDomain>('post', '/research-source-domains', { data: payload }),

  // PATCH /research-source-domains/{id} — notes and/or active. 404 (4063)
  // gone, 409 (4098) switching a 21st on.
  update: (id: number, payload: UpdateSourceDomainPayload) =>
    req<SourceDomain>(
      'patch',
      `/research-source-domains/${encodeURIComponent(id)}`,
      { data: payload }
    ),

  // DELETE /research-source-domains/{id} — 204, permanent. 404 (4063) gone.
  remove: (id: number) =>
    req<void>('delete', `/research-source-domains/${encodeURIComponent(id)}`),
};
