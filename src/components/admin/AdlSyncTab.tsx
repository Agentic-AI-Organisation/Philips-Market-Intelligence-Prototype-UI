import {
  AlertCircle,
  CheckCircle2,
  CircleDashed,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';

import { schedulingApi, type AccountGraphStatus } from '~/api/scheduling';
import { formatRelative } from '~/utils/scheduleTime';

import { SignalScheduleEditor } from './SignalScheduleEditor';

// While a sync is running, re-check the status this often.
const LOADING_POLL_MS = 15_000;

const SUCCESS_STATES = new Set(['ready', 'loaded', 'completed', 'success']);
const FAILURE_STATES = new Set(['failed', 'error']);

type Tone = 'success' | 'failure' | 'running' | 'idle';

function describeStatus(status: string): { label: string; tone: Tone } {
  if (status === 'never_run') return { label: 'Never run', tone: 'idle' };
  if (status === 'loading')
    return { label: 'Sync in progress', tone: 'running' };
  if (SUCCESS_STATES.has(status))
    return { label: 'Up to date', tone: 'success' };
  if (FAILURE_STATES.has(status))
    return { label: 'Last sync failed', tone: 'failure' };
  const text = status.replace(/_/g, ' ');
  return { label: text.charAt(0).toUpperCase() + text.slice(1), tone: 'idle' };
}

const TONE_STYLES: Record<Tone, string> = {
  success: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  failure: 'bg-red-50 text-red-700 border-red-200',
  running: 'bg-brand-50 text-brand-700 border-brand-200',
  idle: 'bg-gray-50 text-gray-600 border-gray-200',
};

function ToneIcon({ tone }: { tone: Tone }) {
  const cls = 'h-3.5 w-3.5 shrink-0';
  if (tone === 'success')
    return <CheckCircle2 className={cls} aria-hidden="true" />;
  if (tone === 'failure')
    return <AlertCircle className={cls} aria-hidden="true" />;
  if (tone === 'running')
    return <Loader2 className={`${cls} animate-spin`} aria-hidden="true" />;
  return <CircleDashed className={cls} aria-hidden="true" />;
}

/** Current state of the ADL → account graph ETL (GET /account-sync/status). */
export function AdlSyncStatusCard() {
  const [status, setStatus] = useState<AccountGraphStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(true);

  const check = useCallback(async () => {
    setChecking(true);
    try {
      setStatus(await schedulingApi.getAccountGraphStatus());
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load status');
    } finally {
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    void check();
  }, [check]);

  const isLoading = status?.status === 'loading';
  useEffect(() => {
    if (!isLoading) return;
    const timer = window.setInterval(() => void check(), LOADING_POLL_MS);
    return () => window.clearInterval(timer);
  }, [isLoading, check]);

  const described = status ? describeStatus(status.status) : null;
  const updatedAt = status?.updated_at ? new Date(status.updated_at) : null;

  return (
    <section
      aria-label="Sync status"
      className="rounded-2xl border border-gray-200 bg-white p-6 shadow-xs"
    >
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-gray-900">Sync status</h2>
          <p className="mt-0.5 text-xs text-gray-500">
            Result of the most recent sync, scheduled or on demand.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void check()}
          disabled={checking}
          aria-label="Refresh status"
          title="Refresh status"
          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-gray-200 text-gray-500 transition-colors hover:bg-gray-50 hover:text-gray-900 focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-hidden disabled:opacity-50"
        >
          <RefreshCw
            size={14}
            className={checking ? 'animate-spin' : undefined}
            aria-hidden="true"
          />
        </button>
      </div>

      <div className="mt-5">
        {error && !status ? (
          <p className="text-xs text-red-700">{error}</p>
        ) : !described ? (
          <p className="text-xs text-gray-500">Checking status…</p>
        ) : (
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium ${TONE_STYLES[described.tone]}`}
              >
                <ToneIcon tone={described.tone} />
                {described.label}
              </span>
              {updatedAt && !Number.isNaN(updatedAt.getTime()) && (
                <span
                  className="text-xs text-gray-500"
                  title={updatedAt.toLocaleString()}
                >
                  Updated {formatRelative(updatedAt)}
                </span>
              )}
            </div>
            {status?.error && (
              <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs break-words text-red-700">
                {status.error}
              </p>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

/**
 * The "Sync status" card is hidden for now. Set to true to show it again
 * (it calls GET /account-sync/status only while shown).
 */
const SHOW_SYNC_STATUS = false;

/** Settings → ADL sync: ETL pipeline configuration. */
export function AdlSyncTab() {
  return (
    <div className="flex w-full flex-col gap-5">
      {SHOW_SYNC_STATUS && <AdlSyncStatusCard />}
      <SignalScheduleEditor
        heading="ETL pipeline schedule"
        description="Controls how often account data is synced from ADL into the account graph."
        loadingText="Loading ETL pipeline schedule…"
        successMessage="ETL pipeline schedule updated"
        load={() => schedulingApi.getAccountGraphSchedule()}
        save={(payload) => schedulingApi.updateAccountGraphSchedule(payload)}
      />
    </div>
  );
}
