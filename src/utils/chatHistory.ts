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
