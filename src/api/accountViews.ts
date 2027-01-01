import { type AccountSort, type AccountsPage, ApiError, toClientList } from '~/api/client';
import {
  type AccountSource,
  type MyAccountsSourceItem,
  type MyAccountsSourcePage,
} from '~/api/myAccounts';
import type { AccountSignal } from '~/api/signals';
import { axiosInstance, isAPIError } from '~/utils/apiClient';

// Saved "views" of the Accounts page — the main "All accounts" page itself
// is unchanged (api.accountsPage, myAccountsApi); a view is a named subset
// layered on top, up to 10 per user. See
// app/services/accounts/account_views_service.py on the backend.

export interface AccountViewSummary {
  view_id: string;
  name: string;
  account_count: number;
  created_at: string;
  updated_at: string;
}

export const MAX_ACCOUNT_VIEWS = 10;

type Method = 'get' | 'post' | 'patch' | 'put' | 'delete';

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

export const accountViewsApi = {
  // GET /account-views
  listViews: (): Promise<AccountViewSummary[]> => req<AccountViewSummary[]>('get', '/account-views'),

  // POST /account-views — defaults to copying every account currently in
  // sourceViewId (undefined meaning the main "All accounts" view); pass
  // startEmpty to skip copying regardless of sourceViewId.
  createView: (args: {
    name: string;
    sourceViewId?: string;
    startEmpty?: boolean;
  }): Promise<AccountViewSummary> =>
    req<AccountViewSummary>('post', '/account-views', undefined, {
      name: args.name,
      source_view_id: args.sourceViewId ?? null,
      start_empty: Boolean(args.startEmpty),
    }),

  // PATCH /account-views/{view_id}
  renameView: (viewId: string, name: string): Promise<AccountViewSummary> =>
    req<AccountViewSummary>(
      'patch',
      `/account-views/${encodeURIComponent(viewId)}`,
      undefined,
      { name }
    ),

  // DELETE /account-views/{view_id}
  deleteView: (viewId: string): Promise<void> =>
    req<void>('delete', `/account-views/${encodeURIComponent(viewId)}`),

  // GET /account-views/{view_id}/accounts — same page shape as
  // api.accountsPage (including the same sort/source controls), restricted
  // to this view's own accounts.
  listViewAccounts: async (
    viewId: string,
    args: {
      limit: number;
      offset: number;
      search?: string;
      sort?: AccountSort;
      source?: string;
    }
  ): Promise<AccountsPage> => {
    const raw = await req<unknown>(
      'get',
      `/account-views/${encodeURIComponent(viewId)}/accounts`,
      {
        limit: args.limit, offset: args.offset, search: args.search || undefined,
        sort: args.sort, source: args.source,
      }
    );
    const items = toClientList(raw);
    const envelope = raw as Partial<AccountsPage> | undefined;
    return {
      items,
      total: typeof envelope?.total === 'number' ? envelope.total : items.length,
      limit: args.limit,
      offset: args.offset,
    };
  },

  // GET /account-views/{view_id}/accounts-with-signals — same page as
  // listViewAccounts, plus this page's own signal columns in the same
  // response, collapsing what would otherwise be two round trips (accounts,
  // then signals for just that page) on every view switch.
  listViewAccountsWithSignals: async (
    viewId: string,
    args: {
      limit: number;
      offset: number;
      search?: string;
      sort?: AccountSort;
      source?: string;
    }
  ): Promise<AccountsPage & { signals: AccountSignal[] }> => {
    const raw = await req<unknown>(
      'get',
      `/account-views/${encodeURIComponent(viewId)}/accounts-with-signals`,
      {
        limit: args.limit, offset: args.offset, search: args.search || undefined,
        sort: args.sort, source: args.source,
      }
    );
    const items = toClientList(raw);
    const envelope = raw as Partial<AccountsPage & { signals: unknown }> | undefined;
    return {
      items,
      total: typeof envelope?.total === 'number' ? envelope.total : items.length,
      limit: args.limit,
      offset: args.offset,
      signals: Array.isArray(envelope?.signals) ? (envelope.signals as AccountSignal[]) : [],
    };
  },

  // GET /account-views/{view_id}/sources — one merged list of every
  // account by default (territory + all Salesforce + custom together, no
  // tabs), or narrowed to just one bucket via the optional source filter
  // (the same "All Sources" control the main Accounts page uses).
  // already_in_view reflects this view's own membership set instead of the
  // caller's global visible set.
  listViewSource: async (
    viewId: string,
    args: { source?: AccountSource; search?: string; limit: number; offset: number }
  ): Promise<MyAccountsSourcePage> => {
    const raw = await req<unknown>(
      'get',
      `/account-views/${encodeURIComponent(viewId)}/sources`,
      {
        source: args.source, search: args.search || undefined,
        limit: args.limit, offset: args.offset,
      }
    );
    const items = toClientList(raw).map((item) => ({
      ...item,
      already_in_view: Boolean((item as Partial<MyAccountsSourceItem>).already_in_view),
    }));
    const envelope = raw as Partial<AccountsPage> | undefined;
    return {
      items,
      total: typeof envelope?.total === 'number' ? envelope.total : items.length,
      limit: args.limit,
      offset: args.offset,
    };
  },

  // POST /account-views/{view_id}/accounts/add — no source needed, unlike
  // myAccountsApi.add, since the picker is one merged list, not per-source
  // tabs. job_ids: any personal signal already visible in this view that
  // these accounts didn't already have data for gets a generation job
  // triggered (empty when nothing needed backfilling) — feed into
  // signalGenerationTracker the same way a manual refresh does.
  addAccountsToView: async (
    viewId: string,
    accountIds: string[]
  ): Promise<{ job_ids: string[] }> => {
    const raw = await req<{ job_ids?: unknown }>(
      'post',
      `/account-views/${encodeURIComponent(viewId)}/accounts/add`,
      undefined,
      { account_ids: accountIds }
    );
    return { job_ids: Array.isArray(raw?.job_ids) ? (raw.job_ids as string[]) : [] };
  },

  // DELETE /account-views/{view_id}/accounts/{account_id}
  removeFromView: (viewId: string, accountId: string): Promise<void> =>
    req<void>(
      'delete',
      `/account-views/${encodeURIComponent(viewId)}/accounts/${encodeURIComponent(accountId)}`
    ),

  // Every account_id currently in this view, paged through limit=500 at a
  // time (mirrors api.fetchAllClients's pattern) — used for an admin's
  // "Refresh column" action, which needs every account in scope, not just
  // the current page.
  listAllAccountIds: async (viewId: string): Promise<string[]> => {
    const all: string[] = [];
    const limit = 500;
    let offset = 0;
    for (let guard = 0; guard < 50; guard++) {
      const page = await accountViewsApi.listViewAccounts(viewId, { limit, offset });
      all.push(...page.items.map((item) => item.account_id));
      if (page.items.length < limit || all.length >= page.total) break;
      offset += limit;
    }
    return all;
  },

  // GET /account-views/default — which view opens by default (null meaning
  // the main "All accounts" view, the permanent fallback).
  getDefaultView: async (): Promise<string | null> => {
    const raw = await req<{ view_id: string | null }>('get', '/account-views/default');
    return raw.view_id;
  },

  // PUT /account-views/default — set (or, with viewId null, clear) the
  // default view.
  setDefaultView: (viewId: string | null): Promise<void> =>
    req<void>('put', '/account-views/default', undefined, { view_id: viewId }),
};

// GET /accounts-with-signals — the "All accounts" (no saved view selected)
// sibling of accountViewsApi.listViewAccountsWithSignals: same page as
// api.accountsPage, plus this page's own signal columns in the same
// response, collapsing the two sequential round trips (accounts, then
// signals for just that page) "All accounts" otherwise needs on every page
// load/filter change into one. Defined here (not in client.ts) so it can
// reuse the AccountSignal type already imported above without creating a
// circular import (signals.ts imports ApiError from client.ts).
export const accountsWithSignalsApi = {
  list: async (args: {
    limit: number;
    offset: number;
    search?: string;
    sort?: AccountSort;
    source?: string;
  }): Promise<AccountsPage & { signals: AccountSignal[] }> => {
    const raw = await req<unknown>('get', '/accounts-with-signals', {
      limit: args.limit, offset: args.offset, search: args.search || undefined,
      sort: args.sort, source: args.source,
    });
    const items = toClientList(raw);
    const envelope = raw as Partial<AccountsPage & { signals: unknown }> | undefined;
    return {
      items,
      total: typeof envelope?.total === 'number' ? envelope.total : items.length,
      limit: args.limit,
      offset: args.offset,
      signals: Array.isArray(envelope?.signals) ? (envelope.signals as AccountSignal[]) : [],
    };
  },
};
