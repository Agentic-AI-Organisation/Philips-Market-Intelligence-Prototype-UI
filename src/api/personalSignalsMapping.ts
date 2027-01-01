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
  /** Stable cross-account id — the signal_id to pass for a cell-level
   * refresh (POST /personal-signals/generate), distinct from `id` above.
   * Absent on a row returned before this field existed server-side. */
  signal_group_id?: number;
}

export interface CreatePersonalSignalPayload {
  signal_title: string;
  signal_prompt: string;
  /** Scopes the new signal to just this saved view (hidden from "All
   * accounts" and every other view) instead of defaulting to visible
   * everywhere. Omit/null when creating from "All accounts" itself. */
  view_id?: string | null;
}

export interface UpdatePersonalSignalPayload {
  signal_title?: string;
  signal_prompt?: string;
}

/**
 * Title -> personal column, from the Accounts table's GET /personal-signals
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
        signal_group_id:
          typeof row.signal_group_id === 'number'
            ? row.signal_group_id
            : undefined,
      });
    }
  }
  return byTitle;
}
