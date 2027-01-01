// Pure helpers for the admin standard-signal catalog API — no axios import,
// so they stay unit-testable on their own (see standardSignals.ts).

// GET /standard-signals row — one smart-column definition shared by every
// user. Inactive rows are hidden everywhere else in the app.
export interface StandardSignal {
  id: number;
  signal_title: string;
  signal_prompt: string;
  default_column_order: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  /**
   * Create/update responses only: set when the backend started generating
   * this column for every account (a new column, or a changed prompt) — poll
   * GET /signal-generation/{id}/status. Null/absent otherwise.
   */
  generation_job_id?: string | null;
}

export interface CreateStandardSignalPayload {
  signal_title: string;
  signal_prompt: string;
}

// PATCH /standard-signals/{id} — only the fields provided are changed.
export interface UpdateStandardSignalPayload {
  signal_title?: string;
  signal_prompt?: string;
  default_column_order?: number;
  is_active?: boolean;
}

export const STANDARD_SIGNAL_TITLE_MAX = 200;

/** Active first, then by column order (the order the Accounts table uses). */
export function sortStandardSignals(rows: StandardSignal[]): StandardSignal[] {
  return [...rows].sort((a, b) => {
    if (a.is_active !== b.is_active) return a.is_active ? -1 : 1;
    return a.default_column_order - b.default_column_order;
  });
}

/** Normalizes the list payload — a non-array yields [] instead of crashing. */
export function toStandardSignalList(data: unknown): StandardSignal[] {
  return Array.isArray(data)
    ? data.filter(
        (row): row is StandardSignal =>
          row !== null &&
          typeof row === 'object' &&
          typeof (row as StandardSignal).id === 'number' &&
          typeof (row as StandardSignal).signal_title === 'string'
      )
    : [];
}

/**
 * Builds a PATCH body containing only what actually changed (trimmed), so
 * an unchanged prompt is never re-sent — re-sending it would clear every
 * account's generated output on the backend.
 */
export function buildStandardSignalUpdate(
  original: Pick<StandardSignal, 'signal_title' | 'signal_prompt'>,
  title: string,
  prompt: string
): UpdateStandardSignalPayload {
  const payload: UpdateStandardSignalPayload = {};
  const nextTitle = title.trim();
  const nextPrompt = prompt.trim();
  if (nextTitle !== original.signal_title) payload.signal_title = nextTitle;
  if (nextPrompt !== original.signal_prompt) payload.signal_prompt = nextPrompt;
  return payload;
}
