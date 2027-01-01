import type { ChatSource } from '~/api/client';
import { ApiError } from '~/api/client';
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
  /**
   * A question in this chat is being answered right now, from any tab,
   * device or page. Older servers omit it. Nothing announces when it turns
   * false: re-read the sessions list while one is answering.
   */
  is_answering?: boolean;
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
  /** This message's chat attachments (POST /chats/{chat_id}/attachments),
   * at most 5. */
  document_ids?: string[];
}

export interface ChatQueryResponse {
  chat_id: string;
  answer: string;
  sources: ChatSource[];
  data_sources: string[];
}

/** POST /query when the question was stopped (POST /query/{id}/stop). */
export interface ChatStoppedResponse {
  chat_id: string;
  stopped: true;
}

export function isStoppedReply(
  reply: ChatQueryResponse | ChatStoppedResponse
): reply is ChatStoppedResponse {
  return (reply as Partial<ChatStoppedResponse>).stopped === true;
}

/** POST /query/{request_id}/stop */
export interface StopQueryResponse {
  request_id: string;
  /** not_running: nothing of this user's runs under that id (already answered, unknown, or another user's). */
  status: 'stopped' | 'not_running';
}

/**
 * POST /query's status when the chat is already answering another question
 * (or the same X-Correlation-ID is still running). Nothing was saved.
 */
export const CHAT_BUSY_STATUS = 409;

/** How a saved answer ended. Missing (older servers) means completed. */
export type ChatMessageStatus = 'completed' | 'error' | 'stopped' | 'timeout';

export interface ChatHistoryMessage {
  role: 'user' | 'assistant';
  content: string;
  metadata: {
    sources?: ChatSource[];
    error?: boolean;
    stopped?: boolean;
  } | null;
  created_at: string;
  status?: ChatMessageStatus;
  /** timeout | failed | content_filter | interrupted, else null. */
  error_code?: string | null;
}

export interface ChatHistoryDetail {
  chat_id: string | null;
  title: string | null;
  /** A question in this chat is still being answered (no answer row yet). */
  pending?: boolean;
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

/**
 * The user-facing message of an error body. FastAPI errors carry `detail`;
 * the app's own errors carry `error_desc` as "SomeError : message", whose
 * prefix is dropped. A text body (responseType 'text') is parsed first.
 */
function errorBodyMessage(data: unknown, fallback: string): string {
  let body = data;
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body);
    } catch {
      return fallback;
    }
  }
  if (!body || typeof body !== 'object') return fallback;
  const { detail, error_desc } = body as {
    detail?: unknown;
    error_desc?: unknown;
  };
  if (detail !== undefined) return detailToMessage(detail);
  if (typeof error_desc === 'string' && error_desc.trim()) {
    return error_desc.replace(/^\s*\w+(Error|Exception)\s*:\s*/, '').trim();
  }
  return fallback;
}

function toApiError(error: unknown): unknown {
  if (!isAPIError(error)) return error;
  return new ApiError(
    error.response?.status ?? 0,
    errorBodyMessage(error.response?.data, error.message)
  );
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
    throw toApiError(error);
  }
}

// ---------------------------------------------------------------------------
// /query — the slow-answer path needs special handling
// ---------------------------------------------------------------------------

/**
 * POST /query. Answers over ~20s are preceded by blank-line heartbeats, so
 * the raw body is parsed manually (leading whitespace tolerated), and a
 * 200 `{"error": "..."}` is treated as a failure rather than an answer.
 *
 * `requestId` is sent as X-Correlation-ID so the question can be stopped
 * (chatApi.stopQuery); a stopped question resolves with `{stopped: true}`.
 * A chat already answering another question fails with an ApiError of
 * status CHAT_BUSY_STATUS (409), and nothing is saved.
 */
export async function sendChatQuery(
  payload: ChatQueryPayload,
  options: { signal?: AbortSignal; requestId?: string } = {}
): Promise<ChatQueryResponse | ChatStoppedResponse> {
  let raw: unknown;
  try {
    const response = await chatAxiosInstance.post('/query', payload, {
      responseType: 'text',
      // Keep the body as received so heartbeat whitespace can't trip the
      // default JSON transform before we've seen it.
      transformResponse: [(data: unknown) => data],
      signal: options.signal,
      headers: options.requestId
        ? { 'X-Correlation-ID': options.requestId }
        : undefined,
    });
    raw = response.data;
  } catch (error) {
    throw toApiError(error);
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
    const chatId = (parsed as { chat_id?: unknown }).chat_id;
    if (
      typeof chatId === 'string' &&
      (parsed as { stopped?: unknown }).stopped === true
    ) {
      return { chat_id: chatId, stopped: true };
    }
    if (
      typeof chatId === 'string' &&
      typeof (parsed as { answer?: unknown }).answer === 'string'
    ) {
      return {
        chat_id: chatId,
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

  /** Stops the signed-in user's question sent with X-Correlation-ID `requestId`. */
  stopQuery: (requestId: string) =>
    req<StopQueryResponse>(
      'post',
      `/query/${encodeURIComponent(requestId)}/stop`
    ),
};
