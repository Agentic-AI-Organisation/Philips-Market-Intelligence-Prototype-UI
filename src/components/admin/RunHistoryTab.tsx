import { ChevronDown, ChevronLeft, ChevronRight, History } from 'lucide-react';
import { Fragment, useEffect, useMemo, useState } from 'react';

import { humanize } from '~/api/client';
import {
  schedulingApi,
  type JobStatus,
  type RunHistoryJob,
  type TriggerType,
} from '~/api/scheduling';
import { LoadingIndicator } from '~/components/LoadingIndicator';
import { accessDeniedMessage, isAccessDenied } from '~/utils/adminRole';
import { formatUtc } from '~/utils/scheduleTime';

import { ZonedTime } from './ScheduleBits';
import { SearchableSelect } from './SearchableSelect';
import { areaLabel } from './areaLabel';
import { useSchedulingLookups } from './useLookups';

const PAGE_SIZE = 100;
const ALL = '__all__';

const TRIGGER_OPTIONS: { value: TriggerType | typeof ALL; label: string }[] = [
  { value: ALL, label: 'All' },
  { value: 'on_demand', label: 'On demand' },
  { value: 'scheduled', label: 'Scheduled' },
];

const DAYS_OPTIONS: { label: string; days: number }[] = [
  { label: 'Past 3 days', days: 3 },
  { label: 'This week', days: 7 },
  { label: 'Last 2 weeks', days: 14 },
  { label: 'This month', days: 30 },
];

const STATUS_META: Record<
  JobStatus,
  { label: string; classes: string; dot: string }
> = {
  queued: {
    label: 'Queued',
    classes: 'bg-gray-100 text-gray-600 ring-gray-500/20',
    dot: 'bg-gray-400',
  },
  processing: {
    label: 'Processing',
    classes: 'bg-info-50 text-info-700 ring-info-600/20',
    dot: 'bg-info-600',
  },
  in_progress: {
    label: 'In progress',
    classes: 'bg-brand-50 text-brand-700 ring-brand-600/20',
    dot: 'bg-brand-500',
  },
  completed: {
    label: 'Completed',
    classes: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20',
    dot: 'bg-emerald-600',
  },
  failed: {
    label: 'Failed',
    classes: 'bg-red-50 text-red-700 ring-red-600/20',
    dot: 'bg-red-600',
  },
  dead_letter: {
    label: 'Dead letter',
    classes: 'bg-warning-50 text-warning-800 ring-warning-600/25',
    dot: 'bg-warning-600',
  },
};

function formatDuration(startedAt: string | null, completedAt: string | null) {
  if (!startedAt || !completedAt) return '—';
  const ms = new Date(completedAt).getTime() - new Date(startedAt).getTime();
  if (Number.isNaN(ms) || ms < 0) return '—';
  const seconds = Math.round(ms / 1000);
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ${seconds % 60}s`;
  const hours = Math.floor(minutes / 60);
  return `${hours}h ${minutes % 60}m`;
}

export function RunHistoryTab() {
  const [trigger, setTrigger] = useState<TriggerType | typeof ALL>(ALL);
  const [days, setDays] = useState<number>(3);
  const [accountId, setAccountId] = useState(ALL);
  const [researchGroupId, setResearchGroupId] = useState(ALL);
  const [page, setPage] = useState(0);
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());

  const [rows, setRows] = useState<RunHistoryJob[] | undefined>(undefined);
  const [listError, setListError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const { accounts, areas, accountsById, areasById } = useSchedulingLookups();

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setListError(null);
    schedulingApi
      .listRunHistory({
        trigger_type: trigger === ALL ? undefined : trigger,
        days,
        account_id: accountId === ALL ? undefined : accountId,
        research_group_id:
          researchGroupId === ALL ? undefined : researchGroupId,
        limit: PAGE_SIZE,
        offset: page * PAGE_SIZE,
      })
      .then((list) => {
        if (cancelled) return;
        setRows(list);
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setListError(
          isAccessDenied(err)
            ? accessDeniedMessage()
            : err instanceof Error
              ? err.message
              : 'Failed to load run history'
        );
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [trigger, days, accountId, researchGroupId, page]);

  const hasNextPage = (rows?.length ?? 0) === PAGE_SIZE;

  const accountOptions = useMemo(
    () => [
      { value: ALL, label: 'All accounts' },
      ...accounts.map((a) => ({
        value: a.account_id,
        label: a.hospital_name,
        hint: a.account_id,
        keywords: [a.account_id],
      })),
    ],
    [accounts]
  );

  const areaOptions = useMemo(
    () => [
      { value: ALL, label: 'All research areas' },
      ...areas.map((g) => ({
        value: g.research_group_id,
        label: humanize(g.name),
      })),
    ],
    [areas]
  );

  function resetPage<T>(setter: (v: T) => void) {
    return (v: T) => {
      setter(v);
      setPage(0);
      setExpandedIds(new Set());
    };
  }

  function toggleExpanded(jobId: string) {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(jobId)) next.delete(jobId);
      else next.add(jobId);
      return next;
    });
  }

  return (
    <section
      aria-labelledby="run-history-heading"
      className="flex flex-col gap-5"
    >
      <div className="flex flex-col gap-4 rounded-xl border border-gray-200 bg-white p-5">
        <div className="flex flex-col gap-1">
          <h2
            id="run-history-heading"
            className="text-base font-semibold text-gray-900"
          >
            Run history
          </h2>
          <p className="text-xs text-gray-500">
            Displays all on demand and scheduled research runs, ordered from
            newest to oldest.
          </p>
        </div>

        <div className="flex flex-col gap-3 md:flex-row md:items-center">
          <SearchableSelect
            ariaLabel="Filter by account"
            value={accountId}
            onChange={resetPage(setAccountId)}
            options={accountOptions}
            placeholder="All accounts"
            searchPlaceholder="Search accounts or IDs…"
            emptyText="No accounts found."
            className="md:w-72"
          />
          <SearchableSelect
            ariaLabel="Filter by research area"
            value={researchGroupId}
            onChange={resetPage(setResearchGroupId)}
            options={areaOptions}
            placeholder="All research areas"
            searchPlaceholder="Search research areas…"
            emptyText="No research areas found."
            className="md:w-64"
          />
          <div
            role="radiogroup"
            aria-label="Trigger type"
            className="flex h-9 items-center gap-0.5 rounded-lg bg-gray-100 p-0.5 md:ml-auto"
          >
            {TRIGGER_OPTIONS.map((option) => (
              <button
                key={option.value}
                type="button"
                role="radio"
                aria-checked={trigger === option.value}
                onClick={() => resetPage(setTrigger)(option.value)}
                className={`h-full flex-1 rounded-md px-3 text-sm font-medium whitespace-nowrap transition-colors outline-hidden focus-visible:ring-2 focus-visible:ring-brand-500 md:flex-none ${
                  trigger === option.value
                    ? 'bg-white text-gray-900 shadow-xs'
                    : 'text-gray-500 hover:text-gray-900'
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>

        <div
          role="radiogroup"
          aria-label="Time window"
          className="flex flex-wrap gap-1.5"
        >
          {DAYS_OPTIONS.map((option) => {
            const active = days === option.days;
            return (
              <button
                key={option.label}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => resetPage(setDays)(option.days)}
                className={`rounded-lg px-3 py-1.5 text-sm font-medium transition-colors outline-hidden focus-visible:ring-2 focus-visible:ring-brand-500 ${
                  active
                    ? 'bg-brand-600 text-white'
                    : 'text-gray-600 hover:bg-gray-100'
                }`}
              >
                {option.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-gray-200 bg-white">
        {listError && (!rows || rows.length === 0) ? (
          <p
            role="alert"
            className="px-6 py-12 text-center text-sm text-red-700"
          >
            Couldn&apos;t load run history. {listError}
          </p>
        ) : !loading && rows?.length === 0 ? (
          <div className="flex flex-col items-center gap-3 px-6 py-14 text-center">
            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-gray-100 text-gray-500">
              <History size={20} aria-hidden="true" />
            </span>
            <div className="flex flex-col gap-1">
              <p className="text-sm font-medium text-gray-900">
                No runs match these filters
              </p>
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1020px] text-left">
              <thead>
                <tr className="border-b border-gray-100 bg-gray-50 text-sm font-semibold text-gray-700">
                  <th className="px-5 py-2.5">Triggered at</th>
                  <th className="px-4 py-2.5">Account</th>
                  <th className="px-4 py-2.5">Research area</th>
                  <th className="px-4 py-2.5">Trigger Type</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5">Duration</th>
                  <th className="px-4 py-2.5">Triggered by</th>
                  <th className="w-12 px-4 py-2.5">
                    <span className="sr-only">Error details</span>
                  </th>
                </tr>
              </thead>
              <tbody className="rise-in-stagger divide-y divide-gray-100">
                {loading && (
                  <tr>
                    <td colSpan={8} className="px-5 pt-4 pb-1">
                      <LoadingIndicator label="Loading run history…" />
                    </td>
                  </tr>
                )}
                {loading &&
                  Array.from({ length: 5 }).map((_, i) => (
                    <tr key={i}>
                      {Array.from({ length: 8 }).map((__, j) => (
                        <td key={j} className="px-4 py-4 first:pl-5">
                          <div className="h-4 w-full max-w-32 animate-pulse rounded bg-gray-100" />
                        </td>
                      ))}
                    </tr>
                  ))}
                {!loading &&
                  rows?.map((row) => {
                    const account = accountsById.get(row.account_id);
                    const expanded = expandedIds.has(row.job_id);
                    const meta = STATUS_META[row.status];
                    return (
                      <Fragment key={row.job_id}>
                        <tr className="hover:bg-gray-50">
                          <td className="px-5 py-3">
                            <ZonedTime iso={row.created_at} timeZone="UTC" />
                          </td>
                          <td className="px-4 py-3">
                            <span className="flex flex-col gap-0.5">
                              <span className="max-w-56 truncate text-sm font-medium text-gray-800">
                                {account?.hospital_name ?? row.account_id}
                              </span>
                              <span className="text-xs text-gray-500">
                                {row.account_id}
                              </span>
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            <span className="inline-flex rounded-md bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-700">
                              {areaLabel(
                                areasById.get(row.research_group_id)?.name,
                                row.research_group_id
                              )}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${
                                row.trigger_type === 'on_demand'
                                  ? 'bg-brand-50 text-brand-700'
                                  : 'bg-gray-100 text-gray-600'
                              }`}
                            >
                              {row.trigger_type === 'on_demand'
                                ? 'On demand'
                                : 'Scheduled'}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${meta.classes}`}
                            >
                              <span
                                className={`h-1.5 w-1.5 rounded-full ${meta.dot}`}
                              />
                              {meta.label}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-sm text-gray-800">
                            {formatDuration(row.started_at, row.completed_at)}
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className="block max-w-48 truncate text-sm text-gray-800"
                              title={row.triggered_by}
                            >
                              {row.triggered_by}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            {row.error_message ? (
                              <button
                                type="button"
                                onClick={() => toggleExpanded(row.job_id)}
                                aria-expanded={expanded}
                                aria-label={`Error details for run ${row.job_id}`}
                                className="rounded-lg p-1.5 text-gray-500 hover:bg-gray-100 hover:text-gray-700"
                              >
                                <ChevronDown
                                  size={16}
                                  className={`transition-transform duration-base ease-standard ${expanded ? 'rotate-180' : ''}`}
                                />
                              </button>
                            ) : null}
                          </td>
                        </tr>
                        {expanded && row.error_message && (
                          <tr className="animate-collapse-in bg-red-50/50">
                            <td colSpan={8} className="px-5 py-3">
                              <p className="mb-1 text-xs font-medium text-red-700">
                                Error
                              </p>
                              <p className="text-sm whitespace-pre-wrap text-gray-800">
                                {row.error_message}
                              </p>
                              {row.started_at && (
                                <p
                                  className="mt-1 text-xs text-gray-500"
                                  title={formatUtc(row.started_at)}
                                >
                                  {`Started ${formatUtc(row.started_at)}`}
                                </p>
                              )}
                              <p
                                className="mt-1 text-xs text-gray-500"
                                title={formatUtc(
                                  row.completed_at ?? row.created_at
                                )}
                              >
                                {row.completed_at
                                  ? `Finished ${formatUtc(row.completed_at)}`
                                  : 'Never finished'}
                                {' · '}
                                <span className="font-mono">{row.job_id}</span>
                              </p>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
              </tbody>
            </table>
          </div>
        )}
        <div className="flex items-center justify-between gap-3 border-t border-gray-100 px-4 py-3">
          <p className="text-xs text-gray-500">
            {rows && rows.length > 0
              ? `Showing ${page * PAGE_SIZE + 1}–${page * PAGE_SIZE + rows.length}`
              : 'No results'}
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page === 0}
              onClick={() => setPage((p) => p - 1)}
              className="flex items-center gap-1.5 rounded-lg border border-gray-300 px-3 py-1.5 text-sm font-medium text-gray-600 hover:bg-gray-50 disabled:opacity-50"
            >
              <ChevronLeft size={14} aria-hidden="true" />
              Previous
            </button>
            <button
              type="button"
              disabled={!hasNextPage}
              onClick={() => setPage((p) => p + 1)}
              className="flex items-center gap-1.5 rounded-lg border border-gray-300 px-3 py-1.5 text-sm font-medium text-gray-600 hover:bg-gray-50 disabled:opacity-50"
            >
              Next
              <ChevronRight size={14} aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
