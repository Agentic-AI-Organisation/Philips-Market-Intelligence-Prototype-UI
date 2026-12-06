import { PlayCircle } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from '~/prototype/router';

import {
  api,
  humanize,
  type GroupOutputEntry,
  type GroupSummaryEntry,
  type ResearchGroup,
  type RunState,
} from '~/api/client';
import { AccountHeader } from '~/components/AccountHeader';
import { AccountDocuments } from '~/components/documents/DocumentsPanel';
import { AccountNotes } from '~/components/notes/NotesPanel';
import { CategoryCard, hasCategoryData } from '~/components/OutputRenderer';
import { PanelChat } from '~/components/PanelChat';
import { SummaryPanel } from '~/components/SummaryPanel';
import { useClientContext } from '~/context/ClientContext';
import { useIsChatAdmin, useIsSchedulingAdmin } from '~/utils/adminRole';

const META_KEYS = new Set(['sources', 'recommended_research_frequency']);
const RUNNING_POLL_INTERVAL_MS = 8000;
// Upper bound for the post-trigger watch (~15 minutes): confirmation must
// arrive by then, otherwise we stop polling and leave the page as-is.
const TRIGGER_WATCH_MAX_POLLS = 112;

export function ResearchInsights() {
  const { selectedAccountId, selectedAccountName } = useClientContext();
  const [searchParams, setSearchParams] = useSearchParams();
  const tabParam = searchParams.get('tab');
  const activeTab =
    tabParam === 'documents' || tabParam === 'notes' ? tabParam : 'intelligence';
  const isSchedulingAdmin = useIsSchedulingAdmin();
  const isChatAdmin = useIsChatAdmin();
  // Same rule as the Settings menu: hidden only once the user is confirmed
  // to be neither a scheduling admin nor a chat admin.
  const canRunNow = !(isSchedulingAdmin === false && isChatAdmin === false);

  const [groups, setGroups] = useState<ResearchGroup[] | undefined>(undefined);
  useEffect(() => {
    api
      .groups()
      .then(setGroups)
      .catch(() => setGroups([]));
  }, []);

  const activeGroupId =
    searchParams.get('group') || groups?.[0]?.research_group_id;
  const activeGroup = groups?.find(
    (g) => g.research_group_id === activeGroupId
  );

  const [entry, setEntry] = useState<GroupOutputEntry | null | undefined>(
    undefined
  );
  const [summaryEntry, setSummaryEntry] = useState<
    GroupSummaryEntry | null | undefined
  >(undefined);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [triggering, setTriggering] = useState(false);
  const [serverStatus, setServerStatus] = useState<RunState | null>(null);

  // Cache keys are now (account_id, research_area_id) pairs since the new
  // endpoints return one account's data per call (no multi-account blob).
  const outputCacheRef = useRef<Map<string, GroupOutputEntry>>(new Map());
  const summaryCacheRef = useRef<Map<string, GroupSummaryEntry>>(new Map());

  const loadOutput = useCallback(
    (force = false) => {
      if (!selectedAccountId || !activeGroupId) return;
      const cacheKey = `${selectedAccountId}::${activeGroupId}`;
      const cached = outputCacheRef.current.get(cacheKey);
      if (cached && !force) {
        setEntry(cached);
        return;
      }
      setLoading(true);
      setError(null);
      api
        .groupOutput(selectedAccountId, activeGroupId)
        .then((output) => {
          outputCacheRef.current.set(cacheKey, output);
          setEntry(output);
        })
        .catch((err) => {
          setEntry(null);
          if (err.status !== 404) {
            setError(err.message ?? 'Failed to load research output');
          }
        })
        .finally(() => setLoading(false));
    },
    [activeGroupId, selectedAccountId]
  );

  const loadSummary = useCallback(
    (force = false) => {
      if (!selectedAccountId || !activeGroupId) return;
      const cacheKey = `${selectedAccountId}::${activeGroupId}`;
      const cached = summaryCacheRef.current.get(cacheKey);
      if (cached && !force) {
        setSummaryEntry(cached);
        return;
      }
      api
        .groupSummary(selectedAccountId, activeGroupId)
        .then((summary) => {
          summaryCacheRef.current.set(cacheKey, summary);
          setSummaryEntry(summary);
        })
        .catch(() => setSummaryEntry(null));
    },
    [activeGroupId, selectedAccountId]
  );

  useEffect(() => {
    loadOutput();
    loadSummary();
  }, [loadOutput, loadSummary]);

  // Scoped status polling for this (account, area) pair: re-poll every 8s
  // while a run is in progress, plus a bounded watch after a manual trigger
  // so fast runs — done before any poll observes "running" — still refresh
  // the page without tab switching.
  const pollTimerRef = useRef<ReturnType<typeof setTimeout>>(undefined);
  const prevStatusRef = useRef<string | null | undefined>(undefined);
  const triggeredAtRef = useRef<number | null>(null);
  const triggerBaselineRef = useRef<string | null>(null);
  const triggerPollsRef = useRef(0);
  // Latest-rendered pair: an in-flight poll resolving after a switch compares
  // its call-time pair against this and drops stale results instead of
  // writing them or rescheduling.
  const currentPairRef = useRef<string>('');
  currentPairRef.current = `${selectedAccountId ?? ''}::${activeGroupId ?? ''}`;

  const pollStatus = useCallback(async () => {
    if (!selectedAccountId || !activeGroupId) return;
    const callKey = `${selectedAccountId}::${activeGroupId}`;
    try {
      const state = await api.groupStatus(selectedAccountId, activeGroupId);
      if (currentPairRef.current !== callKey) return;
      const wasRunning = prevStatusRef.current === 'running';
      prevStatusRef.current = state?.last_run_status ?? null;
      setServerStatus(state);
      if (state?.last_run_status === 'running') {
        pollTimerRef.current = setTimeout(() => {
          void pollStatus();
        }, RUNNING_POLL_INTERVAL_MS);
        return;
      }
      if (triggeredAtRef.current !== null) {
        const ts = state?.last_run_timestamp ?? null;
        const base = triggerBaselineRef.current;
        const fresh = !!ts && (!base || ts > base);
        triggerPollsRef.current += 1;
        if (wasRunning || fresh) {
          triggeredAtRef.current = null;
          loadOutput(true);
          loadSummary(true);
        } else if (triggerPollsRef.current < TRIGGER_WATCH_MAX_POLLS) {
          pollTimerRef.current = setTimeout(() => {
            void pollStatus();
          }, RUNNING_POLL_INTERVAL_MS);
        } else {
          triggeredAtRef.current = null;
        }
      }
    } catch {
      // Status fetch failed — don't crash, just stop polling
    }
  }, [selectedAccountId, activeGroupId, loadOutput, loadSummary]);

  useEffect(() => {
    prevStatusRef.current = undefined;
    triggeredAtRef.current = null;
    triggerPollsRef.current = 0;
    void pollStatus();
    return () => {
      if (pollTimerRef.current) clearTimeout(pollTimerRef.current);
    };
  }, [selectedAccountId, activeGroupId, pollStatus]);

  const isRunning = triggering || serverStatus?.last_run_status === 'running';

  async function runNow() {
    if (!selectedAccountId || !activeGroupId) return;
    setTriggering(true);
    setError(null);
    try {
      triggerBaselineRef.current =
        serverStatus?.last_run_timestamp ?? entry?.generated_at ?? null;
      await api.runGroupForClient(activeGroupId, selectedAccountId);
      triggeredAtRef.current = Date.now();
      triggerPollsRef.current = 0;
      // Check immediately so serverStatus reflects the new run without
      // waiting for the next 8s cycle; the watch above keeps polling until
      // completion is confirmed.
      await pollStatus();
    } catch (err) {
      triggeredAtRef.current = null;
      setError(
        err instanceof Error ? err.message : 'Failed to trigger research run'
      );
    } finally {
      setTriggering(false);
    }
  }

  if (!selectedAccountId) {
    return (
      <p className="text-sm text-gray-500">
        Select a client to view research insights.
      </p>
    );
  }

  if (groups === undefined) {
    return <p className="text-sm text-gray-500">Loading requirement groups…</p>;
  }

  const cards = entry?.data
    ? Object.entries(entry.data).filter(
        ([key, value]) => !META_KEYS.has(key) && hasCategoryData(value)
      )
    : [];

  return (
    <>
      <div className="space-y-5">
        <AccountHeader
          accountId={selectedAccountId}
          tabs={
            <div
              role="tablist"
              aria-label="Account sections"
              className="flex flex-wrap items-center gap-x-6 gap-y-2"
            >
              <AccountTab
                active={activeTab === 'intelligence'}
                onClick={() => setSearchParams({})}
              >
                Intelligence
              </AccountTab>
              {['Opportunities', 'Contacts'].map((label) => (
                <button
                  key={label}
                  type="button"
                  role="tab"
                  aria-selected="false"
                  aria-disabled="true"
                  title="Coming soon"
                  className="-mb-px cursor-not-allowed border-b-2 border-transparent py-2 text-sm font-medium whitespace-nowrap text-gray-400"
                >
                  {label}
                </button>
              ))}
              <AccountTab
                active={activeTab === 'documents'}
                onClick={() => setSearchParams({ tab: 'documents' })}
              >
                Documents
              </AccountTab>
              <AccountTab
                active={activeTab === 'notes'}
                onClick={() => setSearchParams({ tab: 'notes' })}
              >
                Notes
              </AccountTab>
            </div>
          }
        />

        {activeTab === 'notes' ? (
          <AccountNotes
            key={selectedAccountId}
            accountId={selectedAccountId}
            accountName={selectedAccountName ?? 'this account'}
          />
        ) : activeTab === 'documents' ? (
          <AccountDocuments
            key={selectedAccountId}
            accountId={selectedAccountId}
            accountName={selectedAccountName ?? 'this account'}
          />
        ) : (

        <div className="space-y-5 rounded-2xl border border-brand-100 bg-brand-50/30 p-4 sm:p-5">
          <div
            role="tablist"
            aria-label="Research areas within Intelligence"
            className="flex gap-2 overflow-x-auto rounded-xl border border-gray-200 bg-white p-1.5"
          >
            {groups.map((g) => (
              <button
                key={g.research_group_id}
                onClick={() => setSearchParams({ group: g.research_group_id })}
                className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
                  activeGroupId === g.research_group_id
                    ? 'bg-brand-600 text-white'
                    : 'text-gray-600 hover:bg-gray-100'
                }`}
              >
                {humanize(g.name)}
              </button>
            ))}
          </div>

          <div className="flex items-start justify-between rounded-xl border border-gray-200 bg-white p-5">
            <div>
              <h2 className="text-base font-semibold text-gray-900">
                {activeGroup ? humanize(activeGroup.name) : ''}
              </h2>
              <div className="mt-2 flex items-center gap-2">
                <span className="text-xs text-gray-500">
                  {entry?.generated_at
                    ? `Last refreshed on ${new Date(entry.generated_at).toLocaleString()}`
                    : serverStatus?.last_run_timestamp
                      ? `Last refreshed on ${new Date(serverStatus.last_run_timestamp).toLocaleString()}`
                      : 'Never run for this account'}
                </span>
              </div>
            </div>
            {canRunNow && (
              <button
                onClick={runNow}
                disabled={isRunning}
                className="flex items-center gap-2 rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-50"
              >
                <PlayCircle size={16} />
                {isRunning ? 'Running…' : 'Run now'}
              </button>
            )}
          </div>

          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              {error}
            </div>
          )}

          {summaryEntry !== undefined && <SummaryPanel entry={summaryEntry} />}

          {(loading || entry === undefined) && (
            <p className="text-sm text-gray-500">Loading research output…</p>
          )}

          {!loading &&
            entry !== undefined &&
            (cards.length === 0 ? (
              <p className="text-sm text-gray-500">
                No research findings yet for this account and requirement group.
              </p>
            ) : (
              <div className="grid grid-cols-1 gap-4">
                {cards.map(([key, value]) => (
                  <CategoryCard
                    key={key}
                    id={`topic-${key}`}
                    title={humanize(key)}
                    value={value}
                  />
                ))}
              </div>
            ))}
        </div>
        )}
      </div>

      <PanelChat />
    </>
  );
}

function AccountTab({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={`-mb-px border-b-2 py-2 text-sm whitespace-nowrap transition-colors ${
        active
          ? 'border-brand-600 font-semibold text-gray-900'
          : 'border-transparent font-medium text-gray-500 hover:border-gray-300 hover:text-gray-800'
      }`}
    >
      {children}
    </button>
  );
}
