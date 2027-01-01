// Pure helpers for the signal-generation progress API — no axios import, so
// they stay unit-testable on their own (see signalGeneration.ts).

/**
 * GET /signal-generation/{job_id}/status — progress of one bulk generation
 * run, started when a smart column is created or its prompt changes.
 * `status` stays "running" until every account's run has finished, then is
 * "completed" (no failures) or "failed" (at least one account failed).
 */
export interface SignalGenerationStatus {
  status: 'running' | 'completed' | 'failed';
  total: number;
  completed: number;
  failed: number;
}

const STATUSES: ReadonlySet<string> = new Set([
  'running',
  'completed',
  'failed',
]);

const count = (v: unknown) =>
  typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0;

/** Normalizes the status payload; null when it isn't one. */
export function toSignalGenerationStatus(
  data: unknown
): SignalGenerationStatus | null {
  if (!data || typeof data !== 'object') return null;
  const raw = data as Record<string, unknown>;
  if (typeof raw.status !== 'string' || !STATUSES.has(raw.status)) return null;
  return {
    status: raw.status as SignalGenerationStatus['status'],
    total: count(raw.total),
    completed: count(raw.completed),
    failed: count(raw.failed),
  };
}

/**
 * The generation_job_id from a create/update response: an object (standard
 * create/update, personal update) or a list of per-account rows that all
 * share the same id (personal create). Null when the backend started no
 * generation (e.g. a title-only edit) or couldn't enqueue it.
 */
export function generationJobIdOf(data: unknown): string | null {
  const row = Array.isArray(data) ? data[0] : data;
  if (!row || typeof row !== 'object') return null;
  const id = (row as { generation_job_id?: unknown }).generation_job_id;
  return typeof id === 'string' && id.trim() ? id.trim() : null;
}
