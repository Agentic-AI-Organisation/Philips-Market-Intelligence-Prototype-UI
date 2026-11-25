import { axiosInstance, isAPIError } from '~/utils/apiClient';

import { ApiError } from './client';
import type {
  CreatePersonalSignalPayload,
  UpdatePersonalSignalPayload,
} from './personalSignalsMapping';

export type {
  CreatePersonalSignalPayload,
  PersonalSignal,
  UpdatePersonalSignalPayload,
} from './personalSignalsMapping';

// Personal smart columns on research-api — any signed-in user, and each
// column is private to the user who created it.

type Method = 'post' | 'patch' | 'put' | 'delete';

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

export const personalSignalsApi = {
  // POST /signal-columns — 201, one row per account (output empty until
  // generated). No duplicate-title check server-side; the form checks.
  create: (payload: CreatePersonalSignalPayload) =>
    req<unknown>('post', '/signal-columns', payload),

  // PATCH /signal-columns/{id} — partial; applies to every row with this
  // column's title. A changed signal_prompt clears its output. 404 if the
  // id isn't one of this user's personal rows.
  update: (id: number, payload: UpdatePersonalSignalPayload) =>
    req<unknown>('patch', `/signal-columns/${encodeURIComponent(id)}`, payload),

  // DELETE /signal-columns/{id} — removes this personal column (every row
  // with its title) for the signed-in user. 404 if the id isn't one of this
  // user's personal rows.
  delete: (id: number) =>
    req<void>('delete', `/signal-columns/${encodeURIComponent(id)}`),

  // PUT /signal-columns/{id}/preference — this user's position for the
  // column. Applies to every account's row with the same title.
  setOrder: (id: number, columnOrder: number) =>
    req<unknown>(
      'put',
      `/signal-columns/${encodeURIComponent(id)}/preference`,
      { column_order: columnOrder }
    ),
};
