import type { Opportunity } from '~/api/opportunities';

// Sales Performance card (Opportunities tab): this fiscal year's closed
// revenue against last year's, calculated in the browser from GET
// /accounts/{id}/opportunities.
//
// Rules:
// - A deal's year = year of close_date, else expected_order_date.
// - Closed revenue = every deal with is_closed, in that year.
// - Open pipeline = deals not closed whose year is the current year.
// - Amounts are added as-is; the card shows the most common currency.

function yearOf(o: Opportunity): number | null {
  const iso = o.close_date ?? o.expected_order_date;
  if (!iso) return null;
  const year = new Date(iso).getFullYear();
  return Number.isNaN(year) ? null : year;
}

function sumAmount(items: Opportunity[]): number {
  return items.reduce((total, o) => total + (o.amount ?? 0), 0);
}

function mostCommonCurrency(items: Opportunity[]): string {
  const counts = new Map<string, number>();
  for (const o of items) {
    const code = o.currency_iso_code || 'USD';
    counts.set(code, (counts.get(code) ?? 0) + 1);
  }
  let best = 'USD';
  let bestCount = 0;
  for (const [code, count] of counts) {
    if (count > bestCount) {
      best = code;
      bestCount = count;
    }
  }
  return best;
}

export interface SalesPerformance {
  currentYear: number;
  lastYear: number;
  /** Something closed last year, so there's a figure to measure against.
   * Without it the card still shows, at 0%, with no ahead/behind. */
  hasBaseline: boolean;
  lastYearClosedTotal: number;
  lastYearClosedCount: number;
  currentYearClosedTotal: number;
  /** lastYearClosedTotal - currentYearClosedTotal — negative/zero once FY's
   * current-year closed revenue already matches or exceeds last year's. */
  gap: number;
  openPipelineTotal: number;
  /** Clamped to [0, 100] for the progress bar's width. */
  progressPct: number;
  currency: string;
  /** Fewest open deals (largest first) whose amounts sum to the gap; null
   * if there's no gap, or even every open deal wouldn't cover it. */
  dealsToCloseGap: number | null;
  /** openPipelineTotal / gap; null if there's no gap to measure against. */
  coverageRatio: number | null;
}

/** null = nothing to show (the account has no opportunities). */
export function computeSalesPerformance(
  opportunities: readonly Opportunity[],
  now: Date = new Date()
): SalesPerformance | null {
  if (opportunities.length === 0) return null;
  const currentYear = now.getFullYear();
  const lastYear = currentYear - 1;

  const lastYearClosed = opportunities.filter(
    (o) => o.is_closed && yearOf(o) === lastYear
  );
  const currentYearClosed = opportunities.filter(
    (o) => o.is_closed && yearOf(o) === currentYear
  );
  const openThisYear = opportunities.filter(
    (o) => !o.is_closed && yearOf(o) === currentYear
  );

  const lastYearClosedTotal = sumAmount(lastYearClosed);
  // Nothing closed last year: no baseline. Still shown, at 0%.
  const hasBaseline = lastYearClosedTotal > 0;

  const currentYearClosedTotal = sumAmount(currentYearClosed);
  const openPipelineTotal = sumAmount(openThisYear);
  const gap = lastYearClosedTotal - currentYearClosedTotal;

  const progressPct = hasBaseline
    ? Math.max(
        0,
        Math.min(100, (currentYearClosedTotal / lastYearClosedTotal) * 100)
      )
    : 0;

  let dealsToCloseGap: number | null = null;
  if (gap > 0) {
    const sortedOpen = [...openThisYear].sort(
      (a, b) => (b.amount ?? 0) - (a.amount ?? 0)
    );
    let running = 0;
    let count = 0;
    for (const o of sortedOpen) {
      running += o.amount ?? 0;
      count += 1;
      if (running >= gap) break;
    }
    dealsToCloseGap = running >= gap ? count : null;
  }

  const coverageRatio = gap > 0 ? openPipelineTotal / gap : null;
  const counted = [...lastYearClosed, ...currentYearClosed, ...openThisYear];
  // Nothing counted in either year: fall back to the account's own currency.
  const currency = mostCommonCurrency(
    counted.length > 0 ? counted : [...opportunities]
  );

  return {
    currentYear,
    lastYear,
    hasBaseline,
    lastYearClosedTotal,
    lastYearClosedCount: lastYearClosed.length,
    currentYearClosedTotal,
    gap,
    openPipelineTotal,
    progressPct,
    currency,
    dealsToCloseGap,
    coverageRatio,
  };
}
