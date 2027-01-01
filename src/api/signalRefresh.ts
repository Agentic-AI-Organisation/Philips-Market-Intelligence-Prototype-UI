import { axiosInstance, isAPIError } from '~/utils/apiClient';

import { ApiError } from './client';
import type { PersonalSignal } from './personalSignalsMapping';
import type { StandardColumnOption } from './standardColumnPreferencesMapping';

// On-demand account-signal refresh — row/multi-row select, a single cell,
// or every account in the current scope (a whole-column refresh, chunked
// into <=100-account batches by the caller — see Accounts.tsx's
// confirmColumnRefresh) on the Accounts page. User-level endpoints (no
// admin role required) — any signed-in user can trigger these.

export interface SignalRefreshResult {
  job_ids: string[];
}

type Method = 'post';

async function req<T>(method: Method, url: string, data?: unknown): Promise<T> {
  try {
    const response = await axiosInstance.request<T>({ method, url, data });
    return response.data;
  } catch (error) {
    if (isAPIError(error)) {
      const body = error.response?.data as
        { detail?: unknown; message?: unknown } | undefined;
      const detail =
        typeof body?.detail === 'string'
          ? body.detail
          : typeof body?.message === 'string'
            ? body.message
            : error.message;
      throw new ApiError(error.response?.status ?? 0, detail);
    }
    throw error;
  }
}

export const signalRefreshApi = {
  // POST /standard-signals/generate — signalId omitted refreshes every
  // standard column for these accounts; given, just that one (cell-level).
  standard: (accountIds: string[], signalId?: number) =>
    req<SignalRefreshResult>('post', '/standard-signals/generate', {
      account_ids: accountIds,
      signal_id: signalId ?? null,
    }),

  // POST /personal-signals/generate — same shape, signalId is a
  // signal_group_id (not the row's own per-account id).
  personal: (accountIds: string[], signalId?: number) =>
    req<SignalRefreshResult>('post', '/personal-signals/generate', {
      account_ids: accountIds,
      signal_id: signalId ?? null,
    }),
};

export type CellSignalMeta =
  | { isStandard: true; signalId: number }
  | { isStandard: false; signalId: number };

/**
 * What to pass as signal_id for a cell-level refresh of this column, and
 * which endpoint (standard vs personal) to call — resolved from the same
 * title -> column lookups Accounts.tsx already builds for its header menu
 * (personalByTitle/standardOptionByTitle), so no new per-column id lookup
 * is needed. null when the title resolves to neither (shouldn't happen for
 * a column currently rendered in the table, but callers should no-op).
 */
export function resolveCellMeta(
  title: string,
  personalByTitle: ReadonlyMap<string, PersonalSignal>,
  standardOptionByTitle: ReadonlyMap<string, StandardColumnOption>
): CellSignalMeta | null {
  const personal = personalByTitle.get(title);
  if (personal) {
    return typeof personal.signal_group_id === 'number'
      ? { isStandard: false, signalId: personal.signal_group_id }
      : null;
  }
  const standard = standardOptionByTitle.get(title);
  return standard ? { isStandard: true, signalId: standard.id } : null;
}
