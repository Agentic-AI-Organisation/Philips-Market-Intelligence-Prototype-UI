// Pure helpers for personal (user-owned) smart columns — no axios imports,
// so they stay unit-testable on their own.
import {
  isStandardRow,
  type SignalColumnRowLike,
} from './standardColumnPreferencesMapping';

export const PERSONAL_SIGNAL_TITLE_MAX = 200;

/**
 * One personal column. The backend stores one row per account; `id` is any
 * one of those rows — PATCH/DELETE by that id apply to every row with the
 * same title (db_client.update_personal_signal).
 */
export interface PersonalSignal {
  id: number;
  signal_title: string;
  signal_prompt: string;
}

export interface CreatePersonalSignalPayload {
  signal_title: string;
  signal_prompt: string;
}

export interface UpdatePersonalSignalPayload {
  signal_title?: string;
  signal_prompt?: string;
}

/**
 * Title -> personal column, from the Accounts table's GET /signal-columns
 * rows (personal = not standard; see isStandardRow).
 */
export function personalSignalsFromRows(
  rows: ReadonlyArray<SignalColumnRowLike>
): Map<string, PersonalSignal> {
  const byTitle = new Map<string, PersonalSignal>();
  for (const row of rows) {
    if (
      row &&
      typeof row.id === 'number' &&
      row.id > 0 &&
      !isStandardRow(row) &&
      typeof row.signal_title === 'string' &&
      row.signal_title.trim() !== '' &&
      !byTitle.has(row.signal_title)
    ) {
      byTitle.set(row.signal_title, {
        id: row.id,
        signal_title: row.signal_title,
        signal_prompt:
          typeof row.signal_prompt === 'string' ? row.signal_prompt : '',
      });
    }
  }
  return byTitle;
}

/**
 * The backend doesn't reject duplicate titles for personal columns, and
 * the table groups cells by title — so a clash would merge two columns.
 * Returns the clashing title (case/space-insensitive), ignoring the column
 * being edited.
 */
export function findTitleConflict(
  title: string,
  existingTitles: Iterable<string>,
  ignoreTitle?: string
): string | null {
  const normalize = (t: string) => t.trim().replace(/\s+/g, ' ').toLowerCase();
  const wanted = normalize(title);
  if (!wanted) return null;
  const ignored = ignoreTitle === undefined ? null : normalize(ignoreTitle);
  for (const existing of existingTitles) {
    const n = normalize(existing);
    if (n === wanted && n !== ignored) return existing;
  }
  return null;
}
