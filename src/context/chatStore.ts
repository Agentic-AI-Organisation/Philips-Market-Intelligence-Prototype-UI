import type { ChatSource } from '~/api/client';

/** A file sent with a question (shown under it in this session only). */
export interface ChatMessageAttachment {
  id: string;
  name: string;
  file_name: string;
}

export interface ChatMessage {
  id: string;
  text: string;
  isUser: boolean;
  timestamp: Date;
  sources?: ChatSource[];
  /** Questions only: the files attached to it. */
  attachments?: ChatMessageAttachment[];
  error?: boolean;
  /** The user stopped this answer: a muted marker, not an error. */
  stopped?: boolean;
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

/** A Chat Assistant question still waiting for its answer. */
export interface AssistantPendingQuery {
  accountId: string;
  question: ChatMessage;
  /** Sent as a chat's first message: the server doesn't list the chat yet. */
  isNewChat: boolean;
  /** ISO time it was sent. */
  sentAt: string;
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
   * Chat Assistant questions in flight, by chat_id. The request keeps
   * running when the page unmounts (e.g. the user opens another page while
   * a Deep dive is answering); a remounted Chat Assistant shows the question
   * from here and reloads the chat from the server once it's answered.
   */
  assistantPending: Map<string, AssistantPendingQuery>;
  /** chat_ids the server replaced when answering: sent id → server id. */
  assistantRenamed: Map<string, string>;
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
    assistantPending: new Map(),
    assistantRenamed: new Map(),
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
