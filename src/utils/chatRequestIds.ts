/**
 * Request ids of running chat questions, by chat id.
 *
 * Each POST /query is sent with a fresh id as X-Correlation-ID; that id is
 * what POST /query/{request_id}/stop needs. It is kept in sessionStorage
 * (not only in memory) so Stop still works after a page refresh, and it is
 * forgotten once the question ends. The server never hands out request ids,
 * so a question asked in another tab can't be stopped from this one.
 */

const STORAGE_KEY = 'chatRequestIds';
/** Fallback when sessionStorage is unavailable (e.g. blocked storage). */
let memory: Record<string, string> = {};

function readAll(): Record<string, string> {
  let raw: string | null;
  try {
    raw = window.sessionStorage.getItem(STORAGE_KEY);
  } catch {
    return { ...memory };
  }
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {};
    }
    return Object.fromEntries(
      Object.entries(parsed).filter(
        (entry): entry is [string, string] => typeof entry[1] === 'string'
      )
    );
  } catch {
    return {};
  }
}

function writeAll(ids: Record<string, string>) {
  memory = { ...ids };
  try {
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(ids));
  } catch {
    // Storage blocked or full: the in-memory copy still serves this tab.
  }
}

/** A fresh id for one question. Never reuse one while it is running. */
export function createRequestId(): string {
  return crypto.randomUUID();
}

export function rememberRequestId(chatId: string, requestId: string) {
  writeAll({ ...readAll(), [chatId]: requestId });
}

/** The id of the question running in `chatId`, if this tab sent it. */
export function getRequestId(chatId: string | null | undefined): string | null {
  if (!chatId) return null;
  return readAll()[chatId] ?? null;
}

/**
 * Forgets the chat's id. With `requestId`, only if it is still that one, so
 * a call that ends late can't wipe the id of a newer question.
 */
export function forgetRequestId(chatId: string, requestId?: string) {
  const ids = readAll();
  if (!(chatId in ids)) return;
  if (requestId !== undefined && ids[chatId] !== requestId) return;
  delete ids[chatId];
  writeAll(ids);
}

/** The server replaced the chat id: the running question moves with it. */
export function moveRequestId(fromChatId: string, toChatId: string) {
  if (fromChatId === toChatId) return;
  const ids = readAll();
  const requestId = ids[fromChatId];
  if (requestId === undefined) return;
  delete ids[fromChatId];
  ids[toChatId] = requestId;
  writeAll(ids);
}
