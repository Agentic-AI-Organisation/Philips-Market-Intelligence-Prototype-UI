import { axiosInstance, isAPIError } from '~/utils/apiClient';

import { ApiError } from './client';
import {
  toAvailableStandardSignals,
  type AvailableStandardSignal,
} from './standardColumnPreferencesMapping';

export type {
  AvailableStandardSignal,
  StandardColumnOption,
} from './standardColumnPreferencesMapping';

// Per-user show/hide of standard smart columns on the Accounts table.
// research-api, any signed-in user — each user only changes their own view.

export interface StandardColumnPreference {
  user_id: string;
  standard_column_id: number;
  column_order: number;
  is_visible: boolean;
  updated_at: string;
}

type Method = 'get' | 'post' | 'put';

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

export const standardColumnPreferencesApi = {
  // GET /signal-columns/standard/available — active catalog columns this
  // user currently has hidden (or that were added after they were set up).
  listHidden: async (): Promise<AvailableStandardSignal[]> =>
    toAvailableStandardSignals(
      await req<unknown>('get', '/signal-columns/standard/available')
    ),

  // POST /signal-columns/standard/{id} — show it again (idempotent; keeps
  // its previous position). 404 if the column no longer exists.
  show: (standardColumnId: number) =>
    req<StandardColumnPreference>(
      'post',
      `/signal-columns/standard/${encodeURIComponent(standardColumnId)}`
    ),

  // PUT /signal-columns/standard/{id}/preference — hide it from this user's
  // table only. 404 if the user has no preference row for it.
  hide: (standardColumnId: number) =>
    req<StandardColumnPreference>(
      'put',
      `/signal-columns/standard/${encodeURIComponent(standardColumnId)}/preference`,
      { is_visible: false }
    ),

  // PUT /signal-columns/standard/{id}/preference — this user's position for
  // the column (the same endpoint also handles show/hide).
  setOrder: (standardColumnId: number, columnOrder: number) =>
    req<StandardColumnPreference>(
      'put',
      `/signal-columns/standard/${encodeURIComponent(standardColumnId)}/preference`,
      { column_order: columnOrder }
    ),
};
