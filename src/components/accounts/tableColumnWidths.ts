/**
 * Column widths for the Accounts table (table-layout: fixed).
 *
 * - Checkbox column: always CHECKBOX_COL_WIDTH. At least one column is
 *   always auto-width (the signal columns, or with none a slim "No signal
 *   columns · Add columns" hint column), so the browser never stretches it.
 * - Account column: ~22% of the table's width, kept between
 *   ACCOUNT_COL_MIN_WIDTH and ACCOUNT_COL_MAX_WIDTH, so names stay readable
 *   on a small screen without taking half of a wide one — the same with or
 *   without signal columns.
 * - Signal columns: share what's left equally; once that would drop below
 *   SIGNAL_COL_MIN_WIDTH each, the table scrolls sideways (checkbox and
 *   Account stay frozen on the left).
 */
export const CHECKBOX_COL_WIDTH = 44;
export const ACCOUNT_COL_MIN_WIDTH = 260;
export const ACCOUNT_COL_MAX_WIDTH = 360;
export const ACCOUNT_COL_SHARE = 0.22;
export const SIGNAL_COL_MIN_WIDTH = 220;

export interface AccountsTableWidths {
  /** Pixel width of the Account column. */
  account: number;
  /** The table's minimum width — wider than its box means it scrolls. */
  tableMin: number;
}

export function accountsTableWidths(
  /** Width of the table's scroll box in px (0 when not measured yet). */
  boxWidth: number,
  signalColumnCount: number
): AccountsTableWidths {
  const available = Math.max(0, boxWidth - CHECKBOX_COL_WIDTH);
  const account = Math.round(
    Math.min(
      ACCOUNT_COL_MAX_WIDTH,
      Math.max(ACCOUNT_COL_MIN_WIDTH, available * ACCOUNT_COL_SHARE)
    )
  );
  return {
    account,
    tableMin:
      CHECKBOX_COL_WIDTH +
      account +
      // With none, the hint column needs about one column's room.
      Math.max(1, signalColumnCount) * SIGNAL_COL_MIN_WIDTH,
  };
}
