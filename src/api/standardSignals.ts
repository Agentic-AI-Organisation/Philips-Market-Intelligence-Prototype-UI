import { axiosInstance, isAPIError } from '~/utils/apiClient';

import { ApiError } from './client';
import {
  toStandardSignalList,
  type CreateStandardSignalPayload,
  type StandardSignal,
  type UpdateStandardSignalPayload,
} from './standardSignalsMapping';

export type {
  CreateStandardSignalPayload,
  StandardSignal,
  UpdateStandardSignalPayload,
} from './standardSignalsMapping';

// Admin-only CRUD for the standard signal catalog (the shared smart columns
// on the Accounts table). Lives on research-api, gated by acc_int.admin.

type Method = 'get' | 'post' | 'patch' | 'delete';

async function req<T>(method: Method, url: string, data?: unknown): Promise<T> {
  try {
    const response = await axiosInstance.request<T>({ method, url, data });
    return response.data;
  } catch (error) {
    if (isAPIError(error)) {
      // The backend sends { error_code, error_desc, correlation_id } for
      // validation failures (e.g. 4055 = duplicate prompt), and FastAPI's
      // { detail } elsewhere — prefer error_desc so the real reason reaches
      // the UI.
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

export const standardSignalsApi = {
  // GET /standard-signals — every catalog entry, active and inactive.
  list: async (): Promise<StandardSignal[]> =>
    toStandardSignalList(await req<unknown>('get', '/standard-signals')),

  // POST /standard-signals — appended at the end of the column order and
  // fanned out to every account (output empty until the next generation
  // run). 409 if the title already exists.
  create: (payload: CreateStandardSignalPayload) =>
    req<StandardSignal>('post', '/standard-signals', payload),

  // PATCH /standard-signals/{id} — partial update. Changing signal_prompt
  // clears every account's existing output until the next generation run.
  // 404 if missing, 409 on a duplicate title or column order.
  update: (id: number, payload: UpdateStandardSignalPayload) =>
    req<StandardSignal>(
      'patch',
      `/standard-signals/${encodeURIComponent(id)}`,
      payload
    ),

  // DELETE /standard-signals/{id} — 204. A soft delete on the backend
  // (is_active=false): hidden from every user's Accounts table and
  // notification options, but kept in the catalog so it can be restored.
  // 404 if missing.
  delete: (id: number) =>
    req<void>('delete', `/standard-signals/${encodeURIComponent(id)}`),

  // Undo a delete — PATCH is_active back to true. Output for every account
  // is refilled by the backend's next reconciliation/generation run.
  restore: (id: number) => standardSignalsApi.update(id, { is_active: true }),
};
