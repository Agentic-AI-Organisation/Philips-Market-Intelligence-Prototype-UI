// "Deep dive" handoff to the Chat Assistant: the question (built by the
// backend, see api/deepDive.ts) travels in router state and starts a new
// chat on that account. Router state means a reload or a shared link never
// re-sends it.

export interface DeepDiveHandoff {
  accountId: string;
  query: string;
}

const STATE_KEY = 'deepDive';

/** Router state for navigate('/chat-assistant', { state }). */
export function deepDiveState(handoff: DeepDiveHandoff) {
  return { [STATE_KEY]: handoff };
}

/** The handoff carried in `location.state`, if any. */
export function readDeepDiveState(state: unknown): DeepDiveHandoff | null {
  if (!state || typeof state !== 'object') return null;
  const value = (state as Record<string, unknown>)[STATE_KEY];
  if (!value || typeof value !== 'object') return null;
  const { accountId, query } = value as Partial<DeepDiveHandoff>;
  return typeof accountId === 'string' &&
    accountId &&
    typeof query === 'string' &&
    query.trim()
    ? { accountId, query }
    : null;
}
