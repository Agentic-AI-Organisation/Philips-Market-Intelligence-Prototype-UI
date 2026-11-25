import type { ChatSource } from '~/api/client';
import type { ChatAttachment } from '~/api/documents';

export interface ChatMessage {
  id: string;
  text: string;
  isUser: boolean;
  timestamp: Date;
  sources?: ChatSource[];
  /** Files attached to a user message (chat-only). */
  attachments?: ChatAttachment[];
  error?: boolean;
  action?: 'refresh-chat' | 'retry-refresh';
}

/** Upper bound per account thread; keeps long sessions flat in memory. */
export const CHAT_CACHE_CAP = 200;

export class CappedMessageMap extends Map<string, ChatMessage[]> {
  override set(key: string, value: ChatMessage[]): this {
    super.set(
      key,
      value.length > CHAT_CACHE_CAP ? value.slice(-CHAT_CACHE_CAP) : value
    );
    return this;
  }
}

export interface ChatStore {
  /** Confirmed per-account threads (server history merged with local). */
  messageCache: Map<string, ChatMessage[]>;
  /** Asked-but-unanswered user messages, per account. */
  pendingMessages: Map<string, ChatMessage[]>;
  /** Account IDs with a query currently in flight. */
  pendingRequests: Set<string>;
  chatIds: Map<string, string>;
  sessionIds: Map<string, string>;
  /**
   * Accounts whose floating-chat conversation was started with "New chat".
   * Their history is fetched by that exact chat_id — without it the server
   * returns the account's most recent chat, which would bring back the
   * previous conversation before the new one has any messages.
   */
  newChatAccounts: Set<string>;
  /**
   * Re-render subscriber. Containers are mutated outside React (and the
   * mutating PanelChat instance may have unmounted — e.g. send on A, switch
   * to B, response lands while B is mounted), so every mutation that
   * affects rendered state must be followed by notify().
   */
  subscribe(fn: () => void): () => void;
  /** Wake all subscribers after mutating any container. */
  notify(): void;
}

export function createChatStore(): ChatStore {
  const listeners = new Set<() => void>();
  return {
    messageCache: new CappedMessageMap(),
    pendingMessages: new Map(),
    pendingRequests: new Set(),
    chatIds: new Map(),
    sessionIds: new Map(),
    newChatAccounts: new Set(),
    subscribe: (fn: () => void) => {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
    notify: () => {
      listeners.forEach((fn) => fn());
    },
  };
}
