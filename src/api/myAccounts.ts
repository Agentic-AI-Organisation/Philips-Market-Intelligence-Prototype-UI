import { type AccountsPage, type ClientSummary, ApiError, toClientList } from '~/api/client';
import { axiosInstance, isAPIError } from '~/utils/apiClient';

// The Accounts page's add/remove picker — three browsable sources layered
// under the effective "my accounts" set GET /accounts already returns.
// Removing an account doesn't delete it; it's hidden from this user only
// (see app/services/accounts/my_accounts_service.py on the backend).

export type AccountSource = 'territory' | 'all' | 'additional';

export interface MyAccountsSourceItem extends ClientSummary {
  /** Already in this user's effective Accounts-page view — the picker
   * pre-checks (and disables) these so adding is never redundant. */
  already_in_view: boolean;
  /** Only ever set for the "additional" (custom accounts) source. */
  created_by?: string | null;
  /** The signed-in user created it — only ever set for "additional". */
  is_owner?: boolean;
}

export interface MyAccountsSourcePage {
  items: MyAccountsSourceItem[];
  total: number;
  limit: number;
  offset: number;
}

type Method = 'get' | 'post' | 'delete';

async function req<T>(
  method: Method,
  url: string,
  params?: Record<string, string | number | undefined>,
  data?: unknown
): Promise<T> {
  try {
    const response = await axiosInstance.request<T>({ method, url, params, data });
    return response.data;
  } catch (error) {
    if (isAPIError(error)) {
      const body = error.response?.data as
        | { error_desc?: unknown; detail?: unknown; message?: unknown }
        | undefined;
      const pick = (v: unknown) =>
        typeof v === 'string' && v.trim() ? v.trim() : undefined;
      const detail =
        pick(body?.error_desc) ??
        pick(body?.detail) ??
        pick(body?.message) ??
        error.message;
      throw new ApiError(error.response?.status ?? 0, detail);
    }
    throw error;
  }
}

export const myAccountsApi = {
  // GET /my-accounts/sources/{source} — one numbered page of a picker
  // source, independent of the caller's own current account memberships.
  listSource: async (
    source: AccountSource,
    args: { search?: string; limit: number; offset: number }
  ): Promise<MyAccountsSourcePage> => {
    const raw = await req<unknown>('get', `/my-accounts/sources/${source}`, {
      search: args.search || undefined,
      limit: args.limit,
      offset: args.offset,
    });
    const items = toClientList(raw).map((item) => ({
      ...item,
      already_in_view: Boolean(
        (item as Partial<MyAccountsSourceItem>).already_in_view
      ),
    }));
    const envelope = raw as Partial<AccountsPage> | undefined;
    return {
      items,
      total: typeof envelope?.total === 'number' ? envelope.total : items.length,
      limit: args.limit,
      offset: args.offset,
    };
  },

  // Every account_id matching the current search in a source, across every
  // page, EXCLUDING ones already in the user's view — for "select all".
  // Mirrors api.fetchAllClients's paging shape.
  listAllInSource: async (
    source: AccountSource,
    search?: string
  ): Promise<string[]> => {
    const all: string[] = [];
    const limit = 500;
    let offset = 0;
    let seen = 0;
    for (let guard = 0; guard < 50; guard++) {
      const page = await myAccountsApi.listSource(source, { search, limit, offset });
      seen += page.items.length;
      all.push(
        ...page.items.filter((item) => !item.already_in_view).map((item) => item.account_id)
      );
      if (page.items.length < limit || seen >= page.total) break;
      offset += limit;
    }
    return all;
  },

  // POST /my-accounts/add
  add: (accountIds: string[], source: AccountSource): Promise<void> =>
    req<void>('post', '/my-accounts/add', undefined, {
      account_ids: accountIds,
      source,
    }),

  // DELETE /my-accounts/{account_id}
  remove: (accountId: string): Promise<void> =>
    req<void>('delete', `/my-accounts/${encodeURIComponent(accountId)}`),
};
