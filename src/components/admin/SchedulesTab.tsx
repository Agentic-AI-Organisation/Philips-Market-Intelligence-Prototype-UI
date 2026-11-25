import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';

import { ApiError, humanize } from '~/api/client';
import {
  fetchScheduleCoverage,
  schedulingApi,
  type ScheduleConfig,
  type StatusFilter,
} from '~/api/scheduling';
import { accessDeniedMessage, isAccessDenied } from '~/utils/adminRole';

import { ConfirmDialog } from './ConfirmDialog';
import { Cadence } from './ScheduleBits';
import { ScheduleDetails } from './ScheduleDetails';
import { ScheduleFormSheet } from './ScheduleForm';
import { ScheduleTable } from './ScheduleTable';
import { SearchableSelect } from './SearchableSelect';
import { toast } from './toast';
import { useSchedulingLookups } from './useLookups';

const PAGE_SIZE = 20;
const ALL = '__all__';

const STATUS_OPTIONS: { value: StatusFilter; label: string }[] = [
  { value: 'enabled', label: 'Enabled' },
  { value: 'paused', label: 'Paused' },
  { value: 'all', label: 'All' },
];

export function SchedulesTab() {
  const [accountId, setAccountId] = useState(ALL);
  const [researchGroupId, setResearchGroupId] = useState(ALL);
  const [status, setStatus] = useState<StatusFilter>('enabled');
  const [page, setPage] = useState(0);
  const [refreshKey, setRefreshKey] = useState(0);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<ScheduleConfig | null>(null);
  const [detailsRow, setDetailsRow] = useState<ScheduleConfig | null>(null);
  const [pendingIds, setPendingIds] = useState<Set<number>>(new Set());
  const [confirmToggle, setConfirmToggle] = useState<{
    row: ScheduleConfig;
    enabled: boolean;
  } | null>(null);

  const { accounts, areas, accountsById, areasById } = useSchedulingLookups();
  const [coverage, setCoverage] = useState<Map<string, Set<string>>>(new Map());
  // Loaded lazily when the create form opens — the area-card counts and the
  // already-scheduled footnote exist nowhere else, so page loads skip it.
  const [coverageLoading, setCoverageLoading] = useState(false);

  const [rows, setRows] = useState<ScheduleConfig[] | undefined>(undefined);
  const [listError, setListError] = useState<string | null>(null);
  const [loadingList, setLoadingList] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoadingList(true);
    setListError(null);
    const base = {
      account_id: accountId === ALL ? undefined : accountId,
      research_group_id: researchGroupId === ALL ? undefined : researchGroupId,
    };
    const fail = (err: unknown) => {
      if (cancelled) return;
      setListError(
        isAccessDenied(err)
          ? accessDeniedMessage()
          : err instanceof Error
            ? err.message
            : 'Failed to load schedules'
      );
      setLoadingList(false);
    };
    // For status 'all' the is_enabled flag is omitted, so the API returns
    // both enabled and paused rows.
    schedulingApi
      .listSchedules({
        ...base,
        status,
        limit: PAGE_SIZE,
        offset: page * PAGE_SIZE,
      })
      .then((list) => {
        if (cancelled) return;
        setRows(list);
        setLoadingList(false);
      })
      .catch(fail);
    return () => {
      cancelled = true;
    };
  }, [accountId, researchGroupId, status, page, refreshKey]);

  const revalidate = () => setRefreshKey((k) => k + 1);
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
    };
  }

  function refreshCoverage() {
    setCoverageLoading(true);
    fetchScheduleCoverage()
      .then((data) => {
        setCoverage(
          new Map(Object.entries(data).map(([k, v]) => [k, new Set(v)]))
        );
        setCoverageLoading(false);
      })
      .catch(() => setCoverageLoading(false));
  }

  function openCreate() {
    setEditing(null);
    setFormOpen(true);
    refreshCoverage();
  }

  function openEdit(row: ScheduleConfig) {
    setDetailsRow(null);
    setEditing(row);
    setFormOpen(true);
  }

  async function showConflicting(
    row: Pick<ScheduleConfig, 'account_id' | 'research_group_id'>
  ) {
    try {
      const [existing] = await schedulingApi.listSchedules({
        account_id: row.account_id,
        research_group_id: row.research_group_id,
        status: 'enabled',
        limit: 1,
        offset: 0,
      });
      if (existing) {
        setFormOpen(false);
        setDetailsRow(existing);
      }
    } catch {
      // Toast already explains the conflict; viewing is best-effort.
    }
  }

  async function toggleEnabled(row: ScheduleConfig, enabled: boolean) {
    // Every status change goes through the confirm dialog first.
    setConfirmToggle({ row, enabled });
  }

  async function doToggle(row: ScheduleConfig, enabled: boolean) {
    setPendingIds((prev) => new Set(prev).add(row.id));
    try {
      const updated = enabled
        ? await schedulingApi.enableSchedule(row.id)
        : await schedulingApi.disableSchedule(row.id);
      setDetailsRow((current) =>
        current?.id === updated.id ? updated : current
      );
      if (enabled) {
        toast.success('Schedule resumed');
      } else {
        toast.success('Schedule paused', {
          description: 'No further runs will start until it’s resumed.',
        });
      }
      revalidate();
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        toast.error("Can't resume this schedule", {
          description:
            'Another schedule for this account and research area is already enabled. Pause it first.',
          action: { label: 'View it', onClick: () => showConflicting(row) },
        });
      } else if (isAccessDenied(err)) {
        toast.error("You don't have admin access", {
          description: accessDeniedMessage(),
        });
      } else {
        toast.error("Couldn't update schedule", {
          description: err instanceof Error ? err.message : undefined,
        });
      }
    } finally {
      setPendingIds((prev) => {
        const next = new Set(prev);
        next.delete(row.id);
        return next;
      });
    }
  }

  return (
    <section
      aria-labelledby="schedules-heading"
      className="flex flex-col gap-5"
    >
      <div className="flex flex-col gap-4 rounded-xl border border-gray-200 bg-white p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex flex-col gap-1">
            <h2
              id="schedules-heading"
              className="text-base font-semibold text-gray-900"
            >
              Schedules
            </h2>
            <p className="text-xs text-gray-500">
              One active schedule per account and research area.
            </p>
          </div>
          <button
            type="button"
            onClick={openCreate}
            className="flex items-center gap-2 rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700"
          >
            <Plus size={16} aria-hidden="true" />
            New schedule
          </button>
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
            aria-label="Status"
            className="flex h-9 items-center gap-0.5 rounded-lg bg-gray-100 p-0.5 md:ml-auto"
          >
            {STATUS_OPTIONS.map((option) => (
              <button
                key={option.value}
                type="button"
                role="radio"
                aria-checked={status === option.value}
                onClick={() => resetPage(setStatus)(option.value)}
                className={`h-full flex-1 rounded-md px-3 text-sm font-medium transition-colors outline-hidden focus-visible:ring-2 focus-visible:ring-brand-500 md:flex-none ${
                  status === option.value
                    ? 'bg-white text-gray-900 shadow-xs'
                    : 'text-gray-500 hover:text-gray-900'
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-gray-200 bg-white">
        <ScheduleTable
          rows={rows ?? []}
          isLoading={loadingList && !rows}
          error={listError}
          accountsById={accountsById}
          areasById={areasById}
          pendingIds={pendingIds}
          onToggle={toggleEnabled}
          onEdit={openEdit}
          onDetails={setDetailsRow}
          emptyAction={
            <button
              type="button"
              onClick={openCreate}
              className="flex items-center gap-2 rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-600 hover:bg-gray-50"
            >
              <Plus size={16} aria-hidden="true" />
              New schedule
            </button>
          }
          statusFilter={status}
        />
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

      <ScheduleFormSheet
        open={formOpen}
        onClose={() => setFormOpen(false)}
        editing={editing}
        accounts={accounts}
        accountsById={accountsById}
        areas={areas}
        coverage={coverage}
        coverageLoading={coverageLoading}
        onSaved={revalidate}
        onRefresh={revalidate}
      />

      <ScheduleDetails
        row={detailsRow}
        onClose={() => setDetailsRow(null)}
        accountsById={accountsById}
        areasById={areasById}
        pending={detailsRow ? pendingIds.has(detailsRow.id) : false}
        onEdit={openEdit}
        onToggle={toggleEnabled}
      />

      <ConfirmDialog
        open={confirmToggle !== null}
        title={confirmToggle?.enabled ? 'Resume schedule?' : 'Pause schedule?'}
        confirmLabel={
          confirmToggle?.enabled ? 'Resume schedule' : 'Pause schedule'
        }
        onCancel={() => setConfirmToggle(null)}
        onConfirm={() => {
          if (!confirmToggle) return;
          const { row, enabled } = confirmToggle;
          setConfirmToggle(null);
          void doToggle(row, enabled);
        }}
      >
        {confirmToggle && (
          <div className="flex flex-col gap-2">
            <p>
              <span className="font-medium text-gray-900">
                {accountsById.get(confirmToggle.row.account_id)
                  ?.hospital_name ?? confirmToggle.row.account_id}
              </span>{' '}
              ·{' '}
              {humanize(
                areasById.get(confirmToggle.row.research_group_id)?.name ??
                  confirmToggle.row.research_group_id
              )}
            </p>
            <Cadence row={confirmToggle.row} />
            <p className="text-gray-500">
              {confirmToggle.enabled
                ? 'Picks up from the next scheduled time — missed runs aren’t re-run.'
                : 'Stops refreshing until resumed.'}
            </p>
          </div>
        )}
      </ConfirmDialog>
    </section>
  );
}
