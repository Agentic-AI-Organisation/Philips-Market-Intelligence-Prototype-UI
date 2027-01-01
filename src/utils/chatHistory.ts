export interface MergeableMessage {
  id: string;
  isUser: boolean;
  text: string;
}

function messageKey(message: MergeableMessage): string {
  const role = message.isUser ? 'user' : 'assistant';
  const text = message.text
    .replace(/\\n/g, '\n')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
  return `${role}::${text}`;
}

/**
 * Union of server history with locally-known messages. The server is the
 * source of order and identity; anything the server doesn't list yet (a run
 * that completed while the client was on another account, a write still
 * propagating) is appended instead of dropped — a lagging server response
 * must never delete confirmed local data. Once the server catches up, the
 * normalized match collapses both sides into one row (no duplicates).
 */
export function mergeHistory<T extends MergeableMessage>(
  server: T[],
  local: T[]
): T[] {
  const seen = new Set(server.map(messageKey));
  const extras = local.filter((message) => !seen.has(messageKey(message)));
  return [...server, ...extras];
}

/** True when two messages say the same thing (ignoring case and spacing). */
export function sameMessageText(a: string, b: string): boolean {
  return (
    messageKey({ id: '', isUser: true, text: a }) ===
    messageKey({ id: '', isUser: true, text: b })
  );
}

/** Shown under a stopped question (the server saves the same text). */
export const STOPPED_ANSWER_TEXT = 'You stopped this answer.';

/** The fields of a /chat-history row that say how an answer ended. */
export interface HistoryOutcomeFields {
  role: 'user' | 'assistant';
  status?: string | null;
  metadata?: { error?: unknown; stopped?: unknown } | null;
}

/**
 * How a saved answer ended: `status` first (error | timeout | stopped), then
 * the older `metadata.error` / `metadata.stopped` flags. A missing status
 * (older servers) means completed. Questions are never errors.
 */
export function historyOutcome(message: HistoryOutcomeFields): {
  error?: true;
  stopped?: true;
} {
  if (message.role !== 'assistant') return {};
  const { status, metadata } = message;
  if (status === 'stopped') return { stopped: true };
  if (status === 'error' || status === 'timeout') return { error: true };
  if (status && status !== 'completed') return {};
  if (!status) {
    if (metadata?.stopped === true) return { stopped: true };
    if (metadata?.error === true) return { error: true };
  }
  return {};
}

/**
 * The server holds the answer row for `question`: its latest question is
 * that text and an answer row follows it. Used after a failed /query to
 * decide whether the saved history (e.g. "took too long") can replace what
 * the page shows.
 */
export function historyAnswered(
  messages: { role: 'user' | 'assistant'; content: string }[],
  question: string
): boolean {
  const last = messages.at(-1);
  const lastQuestion = [...messages].reverse().find((m) => m.role === 'user');
  return (
    last?.role === 'assistant' &&
    lastQuestion !== undefined &&
    sameMessageText(lastQuestion.content.replace(/\\n/g, '\n'), question)
  );
}
