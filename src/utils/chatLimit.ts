import { appConfigs } from './appConfig';

/**
 * Per-conversation message limit (like ChatGPT's conversation length).
 *
 * Each chat allows CHAT_MESSAGE_LIMIT messages from the user (assistant
 * replies don't count); after that the user starts a new chat. Other chats
 * aren't affected. A warning shows at CHAT_LIMIT_WARNING_PERCENT.
 *
 * Front end only: chatquery-api doesn't enforce this. Chat history returns
 * only the latest messages, so a long chat can't be counted from history
 * alone — the count is also kept per chat in this browser's localStorage,
 * and the higher of the two is used.
 */

export const DEFAULT_CHAT_MESSAGE_LIMIT = 50;
export const DEFAULT_CHAT_LIMIT_WARNING_PERCENT = 85;
/** Chats whose counts are kept; the least recently used are dropped. */
const MAX_TRACKED_CHATS = 200;

export interface ChatLimitSettings {
  limit: number;
  warningPercent: number;
  /** Count at which the warning shows: ceil(limit × percent), e.g. 43 of 50. */
  warnAt: number;
}

export interface ChatUsage extends ChatLimitSettings {
  /** Messages the user has sent in this chat. */
  used: number;
  remaining: number;
  /** used ÷ limit, 0–100, rounded (43 of 50 → 86). */
  percentUsed: number;
  /** used ≥ warnAt (and the limit isn't reached yet). */
  warning: boolean;
  /** used ≥ limit: no more messages in this chat. */
  reached: boolean;
}

export function chatLimitSettings(
  overrides: {
    CHAT_MESSAGE_LIMIT?: number;
    CHAT_LIMIT_WARNING_PERCENT?: number;
  } = appConfigs
): ChatLimitSettings {
  const rawLimit = overrides.CHAT_MESSAGE_LIMIT;
  const limit =
    typeof rawLimit === 'number' && Number.isFinite(rawLimit) && rawLimit >= 1
      ? Math.floor(rawLimit)
      : DEFAULT_CHAT_MESSAGE_LIMIT;
  const rawPercent = overrides.CHAT_LIMIT_WARNING_PERCENT;
  const warningPercent =
    typeof rawPercent === 'number' && rawPercent > 0 && rawPercent <= 100
      ? rawPercent
      : DEFAULT_CHAT_LIMIT_WARNING_PERCENT;
  const warnAt = Math.min(limit, Math.ceil((limit * warningPercent) / 100));
  return { limit, warningPercent, warnAt };
}

/** Usage for a chat in which the user has sent `used` messages. */
export function chatUsage(
  used: number,
  settings: ChatLimitSettings = chatLimitSettings()
): ChatUsage {
  const reached = used >= settings.limit;
  return {
    ...settings,
    used,
    remaining: Math.max(0, settings.limit - used),
    percentUsed: Math.min(100, Math.round((used / settings.limit) * 100)),
    warning: !reached && used >= settings.warnAt,
    reached,
  };
}

// ---- Storage (localStorage, with an in-memory fallback) -------------------

/** chatId → messages sent (`n`) and when it was last updated (`t`). */
type StoredCounts = Record<string, { n: number; t: number }>;

const STORAGE_PREFIX = 'chatMessageCounts:';
const memory = new Map<string, string>();

function readCounts(userId: string): StoredCounts {
  const key = STORAGE_PREFIX + userId;
  let raw: string | null;
  try {
    raw = window.localStorage.getItem(key);
  } catch {
    raw = memory.get(key) ?? null;
  }
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {};
    }
    const counts: StoredCounts = {};
    for (const [chatId, value] of Object.entries(parsed)) {
      const { n, t } = (value ?? {}) as { n?: unknown; t?: unknown };
      if (typeof n === 'number' && n >= 0) {
        counts[chatId] = { n, t: typeof t === 'number' ? t : 0 };
      }
    }
    return counts;
  } catch {
    return {};
  }
}

function writeCounts(userId: string, counts: StoredCounts) {
  // Keep the most recently used chats only, so storage stays small.
  const kept = Object.fromEntries(
    Object.entries(counts)
      .sort(([, a], [, b]) => b.t - a.t)
      .slice(0, MAX_TRACKED_CHATS)
  );
  const key = STORAGE_PREFIX + userId;
  const value = JSON.stringify(kept);
  memory.set(key, value);
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Private mode / storage blocked: the in-memory copy still works for
    // this page.
  }
  notify();
}

// ---- Change notifications -------------------------------------------------

const listeners = new Set<() => void>();

function notify() {
  listeners.forEach((listener) => listener());
}

/** Called when a count changes, in this tab or another one. */
export function subscribeChatUsage(listener: () => void): () => void {
  listeners.add(listener);
  const onStorage = (e: StorageEvent) => {
    if (e.key === null || e.key.startsWith(STORAGE_PREFIX)) listener();
  };
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

// ---- API ------------------------------------------------------------------

/**
 * Usage of one chat. `seen` is how many of the user's messages are on
 * screen (loaded history + this session); the stored count covers messages
 * older than the history returns. A new chat (no id yet) uses `seen`.
 */
export function getChatUsage(
  userId: string,
  chatId: string | null,
  seen: number,
  settings: ChatLimitSettings = chatLimitSettings()
): ChatUsage {
  const stored = chatId ? (readCounts(userId)[chatId]?.n ?? 0) : 0;
  return chatUsage(Math.max(stored, seen), settings);
}

/**
 * Counts one message in a chat, if the limit allows it. Call it right
 * before sending. Synchronous (read, check, write in one go), so two quick
 * sends can't both slip past the last free message.
 */
export function recordChatMessage(
  userId: string,
  chatId: string,
  seen: number,
  settings: ChatLimitSettings = chatLimitSettings(),
  now: number = Date.now()
): { allowed: boolean; usage: ChatUsage } {
  const counts = readCounts(userId);
  const current = Math.max(counts[chatId]?.n ?? 0, seen);
  if (current >= settings.limit) {
    return { allowed: false, usage: chatUsage(current, settings) };
  }
  writeCounts(userId, { ...counts, [chatId]: { n: current + 1, t: now } });
  return { allowed: true, usage: chatUsage(current + 1, settings) };
}

/** Keeps a chat's count when the server assigns it a different id. */
export function moveChatCount(userId: string, fromId: string, toId: string) {
  if (fromId === toId) return;
  const counts = readCounts(userId);
  const from = counts[fromId];
  if (!from) return;
  const next = { ...counts };
  delete next[fromId];
  next[toId] = { n: Math.max(from.n, counts[toId]?.n ?? 0), t: from.t };
  writeCounts(userId, next);
}

// ---- Messages -------------------------------------------------------------

/** "7 messages" / "1 message". */
export function messageCount(count: number): string {
  return `${count} ${count === 1 ? 'message' : 'messages'}`;
}

export function chatLimitWarningText(usage: ChatUsage): string {
  return `You've used ${usage.percentUsed}% of the messages in this chat (${usage.used}/${usage.limit}). Start a new chat to continue your conversation.`;
}

export function chatLimitReachedText(usage: Pick<ChatUsage, 'limit'>): string {
  return `This chat has reached its limit of ${usage.limit} messages. Start a new chat to continue.`;
}
