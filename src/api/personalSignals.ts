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
      // Validation failures come back as { error_code, error_desc,
      // correlation_id } (e.g. a duplicate prompt) — prefer error_desc so the
      // real reason reaches the UI, then FastAPI's { detail }.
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

export const personalSignalsApi = {
  // POST /personal-signals — 201, one row per account (output empty until
  // generated). 409 with error_desc if this user already has a column with
  // the same title (4056) or prompt (4057) — the form shows that message.
  create: (payload: CreatePersonalSignalPayload) =>
    req<unknown>('post', '/personal-signals', payload),

  // PATCH /personal-signals/{id} — partial; applies to every row with this
  // column's title. A changed signal_prompt clears its output. 404 if the
  // id isn't one of this user's personal rows.
  update: (id: number, payload: UpdatePersonalSignalPayload) =>
    req<unknown>('patch', `/personal-signals/${encodeURIComponent(id)}`, payload),

  // DELETE /personal-signals/{id} — removes this personal column (every row
  // with its title) for the signed-in user. 404 if the id isn't one of this
  // user's personal rows.
  delete: (id: number) =>
    req<void>('delete', `/personal-signals/${encodeURIComponent(id)}`),

  // PUT /personal-signals/{id}/preference — this user's position for the
  // column. Applies to every account's row with the same title.
  setOrder: (id: number, columnOrder: number) =>
    req<unknown>(
      'put',
      `/personal-signals/${encodeURIComponent(id)}/preference`,
      { column_order: columnOrder }
    ),

  // PUT /personal-signals/{id}/preference — partial update of this user's
  // own position and/or "All accounts" visibility for the column. Only
  // the fields passed are changed.
  setPreference: (
    id: number,
    body: { column_order?: number; is_visible?: boolean }
  ) =>
    req<unknown>(
      'put',
      `/personal-signals/${encodeURIComponent(id)}/preference`,
      body
    ),
};
