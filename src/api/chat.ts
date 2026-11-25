import type { ChatSource } from '~/api/client';
import { ApiError } from '~/api/client';
import type { ChatAttachment } from '~/api/documents';
import { chatAxiosInstance, isAPIError } from '~/utils/apiClient';

// ---------------------------------------------------------------------------
// Types (Chat API: Frontend Integration Guide)
// ---------------------------------------------------------------------------

/** One row of GET /chat-history/sessions — also the sidebar's data model. */
export interface ChatSession {
  chat_id: string;
  account_id: string;
  title: string | null;
  last_message_at: string;
  pinned_at: string | null;
  /** Groups are out of scope for now; typed so the UI can ignore them safely. */
  group_ids: string[];
}

export interface ChatSessionsResponse {
  sessions: ChatSession[];
}

/** POST /query — chat_id is echoed (possibly replaced) on every response. */
export interface ChatQueryPayload {
  account_id: string;
  user_id: string;
  session_id: string;
  query: string;
  chat_id?: string;
  data_sources?: string[];
  /** Files attached to this message (from POST /chat-attachments). */
  attachment_ids?: string[];
}

export interface ChatQueryResponse {
  chat_id: string;
  answer: string;
  sources: ChatSource[];
  data_sources: string[];
}

export interface ChatHistoryMessage {
  role: 'user' | 'assistant';
  content: string;
  metadata: { sources?: ChatSource[]; attachments?: ChatAttachment[] } | null;
  created_at: string;
}

export interface ChatHistoryDetail {
  chat_id: string | null;
  title: string | null;
  messages: ChatHistoryMessage[];
}

export interface ChatTitleResponse {
  chat_id: string | null;
  title: string | null;
}

export interface ChatRenameResponse {
  chat_id: string | null;
  title: string | null;
}

export interface ChatPinResponse {
  chat_id: string | null;
  pinned: boolean | null;
}

export interface ChatArchiveResponse {
  chat_id: string | null;
}

// ---------------------------------------------------------------------------
// Request plumbing
// ---------------------------------------------------------------------------

type Method = 'get' | 'post';

/** FastAPI 422s carry `{detail: [...]}`; everything else a plain string. */
function detailToMessage(detail: unknown): string {
  if (typeof detail === 'string') return detail;
  if (Array.isArray(detail)) {
    return detail
      .map((d) =>
        d && typeof d === 'object' && 'msg' in d
          ? String((d as { msg: unknown }).msg)
          : JSON.stringify(d)
      )
      .join('; ');
  }
  return JSON.stringify(detail);
}

async function req<T>(
  method: Method,
  url: string,
  options?: { params?: Record<string, string | undefined>; data?: unknown }
): Promise<T> {
  try {
    const response = await chatAxiosInstance.request<T>({
      method,
      url,
      params: options?.params,
      data: options?.data,
    });
    return response.data;
  } catch (error) {
    if (isAPIError(error)) {
      const body = error.response?.data as { detail?: unknown } | undefined;
      throw new ApiError(
        error.response?.status ?? 0,
        body?.detail !== undefined
          ? detailToMessage(body.detail)
          : error.message
      );
    }
    throw error;
  }
}

// ---------------------------------------------------------------------------
// /query — the slow-answer path needs special handling
// ---------------------------------------------------------------------------

/**
 * POST /query. Answers over ~20s are preceded by blank-line heartbeats, so
 * the raw body is parsed manually (leading whitespace tolerated), and a
 * 200 `{"error": "..."}` is treated as a failure rather than an answer.
 */
export async function sendChatQuery(
  payload: ChatQueryPayload,
  signal?: AbortSignal
): Promise<ChatQueryResponse> {
  let raw: unknown;
  try {
    const response = await chatAxiosInstance.post('/query', payload, {
      responseType: 'text',
      // Keep the body as received so heartbeat whitespace can't trip the
      // default JSON transform before we've seen it.
      transformResponse: [(data: unknown) => data],
      signal,
    });
    raw = response.data;
  } catch (error) {
    if (isAPIError(error)) {
      const body = error.response?.data as { detail?: unknown } | undefined;
      throw new ApiError(
        error.response?.status ?? 0,
        body?.detail !== undefined
          ? detailToMessage(body.detail)
          : error.message
      );
    }
    throw error;
  }

  const text =
    typeof raw === 'string'
      ? raw.trim()
      : typeof raw === 'object' && raw !== null
        ? JSON.stringify(raw)
        : String(raw ?? '');

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new ApiError(0, 'Chat service returned an unreadable response.');
  }

  if (parsed && typeof parsed === 'object') {
    if ('error' in parsed) {
      throw new ApiError(
        0,
        String((parsed as { error: unknown }).error) || 'Chat request failed.'
      );
    }
    if (
      typeof (parsed as { chat_id?: unknown }).chat_id === 'string' &&
      typeof (parsed as { answer?: unknown }).answer === 'string'
    ) {
      return {
        chat_id: (parsed as { chat_id: string }).chat_id,
        answer: (parsed as { answer: string }).answer,
        sources: (parsed as { sources?: ChatSource[] }).sources ?? [],
        data_sources:
          (parsed as { data_sources?: string[] }).data_sources ?? [],
      };
    }
  }
  throw new ApiError(0, 'Chat service returned an unreadable response.');
}

// ---------------------------------------------------------------------------
// History, sessions and mutations
// ---------------------------------------------------------------------------

/** GET /chat-history — `{chat_id: null}` for unknown/foreign/deleted chats. */
export const chatApi = {
  listSessions: (userId: string, accountId?: string) =>
    req<ChatSessionsResponse>('get', '/chat-history/sessions', {
      params: { user_id: userId, account_id: accountId },
    }),

  getHistory: (chatId: string, accountId: string, userId: string) =>
    req<ChatHistoryDetail>('get', '/chat-history', {
      params: { chat_id: chatId, account_id: accountId, user_id: userId },
    }),

  getTitle: (chatId: string, accountId: string, userId: string) =>
    req<ChatTitleResponse>('get', '/chat-history/title', {
      params: { chat_id: chatId, account_id: accountId, user_id: userId },
    }),

  renameChat: (
    chatId: string,
    accountId: string,
    userId: string,
    title: string
  ) =>
    req<ChatRenameResponse>('post', '/chat-history/rename', {
      data: {
        account_id: accountId,
        user_id: userId,
        chat_id: chatId,
        title,
      },
    }),

  pinChat: (
    chatId: string,
    accountId: string,
    userId: string,
    pinned: boolean
  ) =>
    req<ChatPinResponse>('post', '/chat-history/pin', {
      data: { account_id: accountId, user_id: userId, chat_id: chatId, pinned },
    }),

  archiveChat: (chatId: string, accountId: string, userId: string) =>
    req<ChatArchiveResponse>('post', '/chat-history/archive', {
      data: { account_id: accountId, user_id: userId, chat_id: chatId },
    }),
};
