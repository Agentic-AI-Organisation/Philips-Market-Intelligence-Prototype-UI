import { ArrowDown, ArrowUp, Info } from 'lucide-react';
import { useMemo, type ReactNode } from 'react';

import type { Opportunity } from '~/api/opportunities';

import { formatCompactAmount } from './accountFormat';
import { computeSalesPerformance } from './salesPerformance';

const RULES =
  'Closed revenue counts closed deals by the year of their close date (or expected order date). ' +
  'Open pipeline = deals not yet closed that are due this year. Fiscal year = calendar year.';

/** Opportunities tab: this fiscal year's closed revenue vs. last year's. */
export function SalesPerformanceCard({
  rows,
  now,
}: {
  /** The account's whole opportunity list (before filters). */
  rows: readonly Opportunity[];
  /** Injectable "today" for tests. */
  now?: Date;
}) {
  const perf = useMemo(() => computeSalesPerformance(rows, now), [rows, now]);
  // No opportunities at all — nothing to show.
  if (!perf) return null;

  const money = (amount: number) =>
    formatCompactAmount(amount, perf.currency) ?? amount.toLocaleString();
  const { gap, coverageRatio, dealsToCloseGap, hasBaseline, lastYear } = perf;
  // Nothing closed last year: shown at 0%, with no ahead/behind (being
  // "ahead of $0" would mislead).
  const ahead = hasBaseline && gap <= 0;
  const behind = hasBaseline && gap > 0;
  const pipelineCoversGap =
    ahead || (coverageRatio !== null && coverageRatio >= 1);
  const pipelineClass = !hasBaseline
    ? 'text-gray-900'
    : pipelineCoversGap
      ? 'text-emerald-600'
      : 'text-amber-600';
  const progress = Math.round(perf.progressPct);

  return (
    <section
      aria-labelledby="sales-performance-heading"
      className="rounded-xl border border-gray-200 bg-white"
    >
      <header className="flex items-start justify-between gap-3 border-b border-gray-100 px-5 py-4">
        <div>
          <h3
            id="sales-performance-heading"
            className="text-base font-semibold text-gray-900"
          >
            Sales Performance
          </h3>
          <p className="mt-0.5 text-sm text-gray-500">
            Opportunity revenue vs. prior year · FY {perf.currentYear}
          </p>
        </div>
        <span
          title={RULES}
          aria-label={`How this is calculated: ${RULES}`}
          role="img"
          className="mt-0.5 text-gray-400"
        >
          <Info size={16} aria-hidden="true" />
        </span>
      </header>

      <dl className="grid grid-cols-1 gap-x-6 gap-y-5 px-5 py-4 sm:grid-cols-2 lg:grid-cols-4">
        <Figure
          label={`Last year closed (FY ${perf.lastYear})`}
          value={money(perf.lastYearClosedTotal)}
          valueClass="text-gray-900"
          note={`${perf.lastYearClosedCount} ${
            perf.lastYearClosedCount === 1 ? 'deal' : 'deals'
          } closed`}
        />
        <Figure
          label="Current year closed (YTD)"
          value={money(perf.currentYearClosedTotal)}
          valueClass={
            !hasBaseline
              ? 'text-gray-900'
              : ahead
                ? 'text-emerald-600'
                : 'text-red-600'
          }
          note={
            !hasBaseline ? (
              `No FY ${lastYear} sales to compare`
            ) : (
              <span
                className={`flex items-center gap-1 ${ahead ? 'text-emerald-600' : 'text-red-600'}`}
              >
                {ahead ? (
                  <ArrowUp size={12} aria-hidden="true" />
                ) : (
                  <ArrowDown size={12} aria-hidden="true" />
                )}
                {money(Math.abs(gap))} {ahead ? 'ahead of' : 'behind'} LY pace
              </span>
            )
          }
        />
        {hasBaseline ? (
          <Figure
            label={ahead ? 'Ahead of last year' : 'To exceed last year'}
            value={money(Math.abs(gap))}
            valueClass={ahead ? 'text-emerald-600' : 'text-red-600'}
            note={ahead ? 'already ahead' : 'needed to close gap'}
          />
        ) : (
          <Figure
            label="Compared with last year"
            value="—"
            valueClass="text-gray-400"
            note={`No deals closed in FY ${lastYear}`}
          />
        )}
        <Figure
          label="Open pipeline value"
          value={money(perf.openPipelineTotal)}
          valueClass={pipelineClass}
          note={
            !hasBaseline ? (
              'Due to close this year'
            ) : (
              <span className={pipelineClass}>
                {ahead
                  ? 'No gap to cover'
                  : pipelineCoversGap
                    ? 'Covers gap if closed'
                    : 'Short of closing the gap'}
              </span>
            )
          }
        />
      </dl>

      <div className="border-t border-gray-100 px-5 py-4">
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-gray-500">
          <span id="sales-progress-label">
            Progress toward last year&apos;s closed value
          </span>
          <span className="tabular-nums">
            {hasBaseline ? (
              <>
                {progress}% — {money(perf.currentYearClosedTotal)} of{' '}
                {money(perf.lastYearClosedTotal)}
              </>
            ) : (
              `0% — no FY ${lastYear} closed value to measure against`
            )}
          </span>
        </div>
        <div
          role="progressbar"
          aria-labelledby="sales-progress-label"
          aria-valuenow={progress}
          aria-valuemin={0}
          aria-valuemax={100}
          className="mt-2 h-2 overflow-hidden rounded-full bg-gray-100"
        >
          <div
            className="h-full rounded-full bg-brand-600 transition-[width]"
            style={{ width: `${perf.progressPct}%` }}
          />
        </div>

        {behind && (
          <p className="mt-3 text-sm text-gray-500">
            Closing the{' '}
            <span className="font-semibold text-red-600">{money(gap)}</span> gap
            requires{' '}
            {dealsToCloseGap !== null
              ? `winning at least ${dealsToCloseGap} open ${
                  dealsToCloseGap === 1 ? 'deal' : 'deals'
                } before year-end`
              : 'winning every open deal this year, and it would still fall short'}
            {coverageRatio !== null &&
              `. Pipeline coverage is ${coverageRatio.toFixed(1)}× — ${
                coverageRatio >= 1.2
                  ? 'on track if conversion holds.'
                  : coverageRatio >= 1
                    ? 'tight; most of the pipeline must convert.'
                    : 'not enough pipeline to close the gap.'
              }`}
          </p>
        )}
      </div>
    </section>
  );
}

function Figure({
  label,
  value,
  valueClass,
  note,
}: {
  label: string;
  value: string;
  valueClass: string;
  note: ReactNode;
}) {
  return (
    <div className="min-w-0">
      <dt className="text-sm text-gray-500">{label}</dt>
      <dd
        className={`mt-1 truncate text-2xl font-bold tabular-nums ${valueClass}`}
      >
        {value}
      </dd>
      <dd className="mt-1 text-sm text-gray-500">{note}</dd>
    </div>
  );
}
