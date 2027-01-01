// Pure helpers for per-user smart-column visibility — no axios imports, so
// they stay unit-testable on their own.

/** One row of GET /standard-signals/available (a hidden column). */
export interface AvailableStandardSignal {
  standard_column_id: number;
  signal_title: string;
  signal_prompt: string;
  column_order: number;
}

/** One entry in the Accounts page "Columns" picker. */
export interface StandardColumnOption {
  id: number;
  title: string;
  visible: boolean;
  /** The column's prompt instructions, when known. */
  prompt?: string;
}

/** Title -> prompt for every standard row in the user's current Accounts table. */
export function standardPromptsByTitle(
  rows: ReadonlyArray<SignalColumnRowLike>
): Map<string, string> {
  const prompts = new Map<string, string>();
  for (const row of rows) {
    if (
      !row ||
      typeof row.signal_title !== 'string' ||
      typeof row.signal_prompt !== 'string' ||
      !row.signal_prompt.trim() ||
      !isStandardRow(row) ||
      prompts.has(row.signal_title)
    ) {
      continue;
    }
    prompts.set(row.signal_title, row.signal_prompt.trim());
  }
  return prompts;
}

function isAvailableStandardSignal(
  value: unknown
): value is AvailableStandardSignal {
  if (!value || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.standard_column_id === 'number' &&
    typeof v.signal_title === 'string'
  );
}

export function toAvailableStandardSignals(
  data: unknown
): AvailableStandardSignal[] {
  return Array.isArray(data) ? data.filter(isAvailableStandardSignal) : [];
}

export interface SignalColumnRowLike {
  id?: unknown;
  signal_title?: unknown;
  signal_prompt?: unknown;
  is_standard?: unknown;
  standard_column_id?: unknown;
  signal_group_id?: unknown;
}

/**
 * Whether a GET /personal-signals row is a standard column. Uses the explicit
 * `is_standard` flag; only when it's missing does it fall back to the
 * backend's documented id convention (standard rows carry their catalog id
 * negated, personal rows their own positive serial id).
 */
export function isStandardRow(row: SignalColumnRowLike): boolean {
  if (typeof row.is_standard === 'boolean') return row.is_standard;
  return typeof row.id === 'number' && row.id < 0;
}

/** Catalog id for a standard row — `standard_column_id`, else the negated id. */
export function standardColumnIdOf(row: SignalColumnRowLike): number | null {
  if (typeof row.standard_column_id === 'number') return row.standard_column_id;
  if (typeof row.id === 'number' && row.id < 0) return -row.id;
  return null;
}

/** Title -> standard_column_id for every standard column in the user's current Accounts table. */
export function visibleStandardColumnIds(
  rows: ReadonlyArray<SignalColumnRowLike>
): Map<string, number> {
  const ids = new Map<string, number>();
  for (const row of rows) {
    if (
      !row ||
      typeof row.signal_title !== 'string' ||
      row.signal_title.trim() === '' ||
      !isStandardRow(row)
    ) {
      continue;
    }
    const id = standardColumnIdOf(row);
    if (id !== null) ids.set(row.signal_title, id);
  }
  return ids;
}

/**
 * Every standard column the user can pick from: the ones currently in the
 * table plus the hidden ones. `overrides` (id -> visible) holds the user's
 * latest choices so the picker reflects them before the data refetches.
 * Ordered like the table: `knownOrder` titles first, the rest A–Z.
 */
export function buildColumnOptions(
  visible: ReadonlyMap<string, number>,
  available: ReadonlyArray<AvailableStandardSignal>,
  overrides: ReadonlyMap<number, boolean>,
  knownOrder: ReadonlyArray<string>,
  /** Title -> prompt for the visible columns (hidden ones carry their own). */
  visiblePrompts?: ReadonlyMap<string, string>
): StandardColumnOption[] {
  const byId = new Map<number, StandardColumnOption>();
  // Only sets `prompt` when there is one, so options without it keep their shape.
  const withPrompt = (option: StandardColumnOption, prompt?: string) =>
    prompt ? { ...option, prompt } : option;
  for (const signal of available) {
    byId.set(
      signal.standard_column_id,
      withPrompt(
        {
          id: signal.standard_column_id,
          title: signal.signal_title,
          visible: false,
        },
        typeof signal.signal_prompt === 'string'
          ? signal.signal_prompt.trim()
          : undefined
      )
    );
  }
  // In the table wins over a (possibly stale) "available" entry.
  for (const [title, id] of visible) {
    byId.set(
      id,
      withPrompt(
        { id, title, visible: true },
        visiblePrompts?.get(title) || byId.get(id)?.prompt
      )
    );
  }
  const options = [...byId.values()].map((option) =>
    overrides.has(option.id)
      ? { ...option, visible: overrides.get(option.id) === true }
      : option
  );
  const rank = (title: string) => {
    const i = knownOrder.indexOf(title);
    return i === -1 ? knownOrder.length : i;
  };
  return options.sort(
    (a, b) => rank(a.title) - rank(b.title) || a.title.localeCompare(b.title)
  );
}
