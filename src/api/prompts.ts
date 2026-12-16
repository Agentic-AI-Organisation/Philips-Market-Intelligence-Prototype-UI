import { axiosInstance, isAPIError } from '~/utils/apiClient';

import { ApiError } from './client';

export interface SystemPrompt {
  id: number;
  name: string;
  prompt_text: string;
  is_quick_prompt: boolean;
  created_by: string;
  updated_by: string;
  created_at: string;
  updated_at: string;
}

export interface QuickPrompt {
  id: number;
  name: string;
  prompt_text: string;
}

export interface SavedPrompt {
  id: number;
  user_id: string;
  name: string;
  prompt_text: string;
  created_at: string;
  updated_at?: string;
}

export interface CreateSavedPromptPayload {
  name: string;
  prompt_text: string;
}

export type UpdateSavedPromptPayload = Partial<CreateSavedPromptPayload>;

export interface CreateSystemPromptPayload {
  name: string;
  prompt_text: string;
}

export type UpdateSystemPromptPayload = Partial<CreateSystemPromptPayload>;

type Method = 'get' | 'post' | 'patch' | 'delete';

async function req<T>(method: Method, url: string, data?: unknown): Promise<T> {
  try {
    const response = await axiosInstance.request<T>({ method, url, data });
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
      throw new ApiError(error.response?.status ?? 0, detail || error.message);
    }
    throw error;
  }
}

export const promptsApi = {
  // GET /quick-prompts — signed-in only, no admin role needed. The
  // quick-flagged system prompts (≤3), global across all accounts.
  listQuickPrompts: async (): Promise<QuickPrompt[]> => {
    const data = await req<QuickPrompt[] | { prompts?: QuickPrompt[] }>(
      'get',
      '/quick-prompts'
    );
    return Array.isArray(data) ? data : (data.prompts ?? []);
  },

  // GET /system-prompts — admin-gated. Full library for the admin panel.
  // Tolerates an enveloped ({ prompts: [...] }) response shape.
  listSystemPrompts: async (): Promise<SystemPrompt[]> => {
    const data = await req<SystemPrompt[] | { prompts?: SystemPrompt[] }>(
      'get',
      '/system-prompts'
    );
    return Array.isArray(data) ? data : (data.prompts ?? []);
  },

  // POST /system-prompts — admin-gated. Starts out not a quick prompt.
  createSystemPrompt: (payload: CreateSystemPromptPayload) =>
    req<SystemPrompt>('post', '/system-prompts', payload),

  // PATCH /system-prompts/{id} — admin-gated partial update. 404 if gone.
  updateSystemPrompt: (id: number, payload: UpdateSystemPromptPayload) =>
    req<SystemPrompt>(
      'patch',
      `/system-prompts/${encodeURIComponent(id)}`,
      payload
    ),

  // DELETE /system-prompts/{id} — admin-gated, no soft-delete. 204.
  deleteSystemPrompt: (id: number) =>
    req<void>('delete', `/system-prompts/${encodeURIComponent(id)}`),

  // PATCH /system-prompts/{id}/quick-prompt — admin-gated. 409 when
  // enabling would exceed the quick-prompt cap.
  setQuickPrompt: (id: number, enabled: boolean) =>
    req<SystemPrompt>(
      'patch',
      `/system-prompts/${encodeURIComponent(id)}/quick-prompt`,
      { enabled }
    ),

  // GET /saved-prompts — the signed-in user's own prompts, newest first.
  listSavedPrompts: async (): Promise<SavedPrompt[]> => {
    const data = await req<SavedPrompt[] | { prompts?: SavedPrompt[] }>(
      'get',
      '/saved-prompts'
    );
    return Array.isArray(data) ? data : (data.prompts ?? []);
  },

  // POST /saved-prompts — always inserts. 409 at the 50-prompt cap.
  createSavedPrompt: (payload: CreateSavedPromptPayload) =>
    req<SavedPrompt>('post', '/saved-prompts', payload),

  // PATCH /saved-prompts/{id} — ownership-checked (404 when missing or
  // belonging to someone else).
  updateSavedPrompt: (id: number, payload: UpdateSavedPromptPayload) =>
    req<SavedPrompt>(
      'patch',
      `/saved-prompts/${encodeURIComponent(id)}`,
      payload
    ),

  // DELETE /saved-prompts/{id} — ownership-checked. 204.
  deleteSavedPrompt: (id: number) =>
    req<void>('delete', `/saved-prompts/${encodeURIComponent(id)}`),
};
