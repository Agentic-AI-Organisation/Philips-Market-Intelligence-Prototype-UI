import type { Opportunity, OpportunityLineItem } from '~/api/opportunities';
import type { SortState } from '~/components/listControls/ListControls';

import {
  byNumber,
  byText,
  compareNullable,
  dateValue,
  textMatches,
} from './accountFormat';

// Search / filter / sort for the Opportunities tab — GET
// /accounts/{id}/opportunities returns the whole list, so this runs in the
// browser.

export type OpportunitySortKey = 'name' | 'amount';

export interface OpportunityFilters {
  query: string;
  /** Exact stage_name; '' = any. */
  stage: string;
  /** Calendar year of the close date, e.g. '2025'; '' = any. */
  closeYear: string;
}

export const NO_OPPORTUNITY_FILTERS: OpportunityFilters = {
  query: '',
  stage: '',
  closeYear: '',
};

const amountOf = (o: Opportunity) =>
  typeof o.amount === 'number' && Number.isFinite(o.amount) ? o.amount : null;

/**
 * The date a deal is shown and filtered by: when a closed deal actually
 * closed, otherwise its planned close date.
 */
export function closeDateOf(o: Opportunity): string | null {
  return o.is_closed ? (o.actual_close_date ?? o.close_date) : o.close_date;
}

/** Calendar year of the close date (see closeDateOf); null when none. */
export function closeYearOf(o: Opportunity): number | null {
  const ms = dateValue(closeDateOf(o));
  return Number.isNaN(ms) ? null : new Date(ms).getFullYear();
}

/** Close years present in the list, newest first (filter dropdown options). */
export function distinctCloseYears(
  rows: readonly Opportunity[] | null
): number[] {
  const years = new Set<number>();
  for (const row of rows ?? []) {
    const year = closeYearOf(row);
    if (year !== null) years.add(year);
  }
  return [...years].sort((a, b) => b - a);
}

export function selectOpportunities(
  rows: readonly Opportunity[],
  f: OpportunityFilters,
  sort: SortState<OpportunitySortKey>
): Opportunity[] {
  return rows
    .filter(
      (o) =>
        (!f.stage || o.stage_name === f.stage) &&
        (!f.closeYear || String(closeYearOf(o)) === f.closeYear) &&
        textMatches(
          f.query,
          o.name,
          o.stage_name,
          o.next_step,
          o.business_group,
          o.business_type,
          o.reason
        )
    )
    .sort((a, b) =>
      sort.key === 'amount'
        ? compareNullable(amountOf(a), amountOf(b), sort.dir, byNumber)
        : compareNullable(a.name || null, b.name || null, sort.dir, byText)
    );
}

/** Distinct non-empty values of one field, A→Z (filter dropdown options). */
export function distinctValues(
  rows: readonly Opportunity[] | null,
  field: 'stage_name' | 'business_group'
): string[] {
  const values = new Set<string>();
  for (const row of rows ?? []) {
    const v = row[field]?.trim();
    if (v) values.add(v);
  }
  return [...values].sort(byText);
}

/**
 * Sum of total_price per currency, in first-seen order. Rows without a
 * total are skipped; sums are rounded to cents to drop float noise.
 */
export function lineItemTotals(
  items: OpportunityLineItem[]
): { currency: string; total: number }[] {
  const sums = new Map<string, number>();
  for (const li of items) {
    if (typeof li.total_price !== 'number' || !Number.isFinite(li.total_price))
      continue;
    const currency = li.currency_iso_code?.trim() ?? '';
    sums.set(currency, (sums.get(currency) ?? 0) + li.total_price);
  }
  return [...sums].map(([currency, total]) => ({
    currency,
    total: Math.round(total * 100) / 100,
  }));
}
