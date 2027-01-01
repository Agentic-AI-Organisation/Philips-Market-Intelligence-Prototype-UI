import { useQuery } from '@tanstack/react-query';
import { Loader2, PlayCircle } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useSearchParams } from '~/prototype/router';

import {
  api,
  humanize,
  RESEARCH_GROUPS_QUERY_KEY,
  type GroupOutputEntry,
  type GroupSummaryEntry,
  type ResearchGroup,
  type RunState,
} from '~/api/client';
import { AccountHeader } from '~/components/AccountHeader';
import { CenteredLoading } from '~/components/CenteredLoading';
import { CategoryCard, hasCategoryData } from '~/components/OutputRenderer';
import { PanelChat } from '~/components/PanelChat';
import { SummaryPanel } from '~/components/SummaryPanel';
import { AccountContacts } from '~/components/account/AccountContacts';
import { AccountInsights } from '~/components/account/AccountInsights';
import { AccountOpportunities } from '~/components/account/AccountOpportunities';
import { useAccountNotFoundReporter } from '~/components/account/accountAccess';
import { AccountDocuments } from '~/components/documents/DocumentsPanel';
import { AccountNotes } from '~/components/notes/NotesPanel';
import { useClientContext } from '~/context/ClientContext';
import { useIsChatAdmin, useIsSchedulingAdmin } from '~/utils/adminRole';

type AccountTabId =
  | 'intelligence'
  | 'insights'
  | 'opportunities'
  | 'contacts'
  | 'documents'
  | 'notes';

/** Tabs that open from ?tab= (Intelligence is the default, no param). */
const URL_TABS: ReadonlySet<string> = new Set<AccountTabId>([
  'insights',
  'opportunities',
  'contacts',
  'documents',
  'notes',
]);

const META_KEYS = new Set(['sources', 'recommended_research_frequency']);
const RUNNING_POLL_INTERVAL_MS = 8000;
// Upper bound for the post-trigger watch (~15 minutes): confirmation must
// arrive by then, otherwise we stop polling and leave the page as-is.
const TRIGGER_WATCH_MAX_POLLS = 112;

export function ResearchInsights() {
  const { selectedAccountId, selectedAccountName } = useClientContext();
  const reportAccountNotFound = useAccountNotFoundReporter();
  const [searchParams, setSearchParams] = useSearchParams();
  // Account sections, kept in the URL (?tab=insights, ?tab=notes, …) so a
  // refresh or a shared link reopens the same tab. Other params (e.g. group)
  // are kept; the Notes tab's own page params (note, mode) and the Insights
  // tab's linked insight (insight) are not.
  const tabParam = searchParams.get('tab');
  const activeTab: AccountTabId =
    tabParam && URL_TABS.has(tabParam)
      ? (tabParam as AccountTabId)
      : 'intelligence';
  const selectTab = (tab: AccountTabId) =>
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.delete('note');
      next.delete('mode');
      next.delete('insight');
      if (tab === 'intelligence') next.delete('tab');
      else next.set('tab', tab);
      return next;
    });
  // ?tab=insights&insight={id}: the open insight — clicked in the list or
  // opened by a link (e.g. a notification email's "View insight"), so a
  // refresh or shared URL reopens it. Opening and closing replace the
  // history entry, so Back leaves the page rather than stepping through
  // every insight viewed.
  const linkedInsightId = searchParams.get('insight');
  const setLinkedInsight = useCallback(
    (insightId: number | null) =>
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (insightId === null) next.delete('insight');
          else next.set('insight', String(insightId));
          return next;
        },
        { replace: true }
      ),
    [setSearchParams]
  );
  const openLinkedInsight = useCallback(
    (insightId: number) => setLinkedInsight(insightId),
    [setLinkedInsight]
  );
  const closeLinkedInsight = useCallback(
    () => setLinkedInsight(null),
    [setLinkedInsight]
  );
  const isSchedulingAdmin = useIsSchedulingAdmin();
  const isChatAdmin = useIsChatAdmin();
  // Same rule as the Settings menu: hidden only once the user is confirmed
  // to be neither a scheduling admin nor a chat admin.
  const canRunNow = !(isSchedulingAdmin === false && isChatAdmin === false);

  // Global, static reference data (same for every account) — cached under
  // RESEARCH_GROUPS_QUERY_KEY so a revisit to this tab reads from cache
  // instead of refetching, and prefetched in the background right after
  // login (see main.tsx) so the first visit is often already warm too.
  // Defaults to [] once settled (success or error) rather than staying
  // undefined forever on failure, same as the old .catch(() => setGroups([])).
  const { data: groupsData, isPending: groupsPending } = useQuery<
    ResearchGroup[]
  >({
    queryKey: RESEARCH_GROUPS_QUERY_KEY,
    queryFn: () => api.groups(),
  });
  const groups = groupsData ?? [];

  const activeGroupId =
    searchParams.get('group') || groups[0]?.research_group_id;
  const activeGroup = groups.find((g) => g.research_group_id === activeGroupId);

  // Every research area of every account is its own "tab" with its own run.
  // All run state below is stored per pair key, so one tab's run can never
  // show up on another.
  const pairKey =
    selectedAccountId && activeGroupId
      ? `${selectedAccountId}::${activeGroupId}`
      : '';
  // Latest-rendered pair: async work started for another pair compares
  // against this and drops its result instead of showing it here.
  const currentPairRef = useRef<string>('');
  currentPairRef.current = pairKey;

  const [entry, setEntry] = useState<GroupOutputEntry | null | undefined>(
    undefined
  );
  const [summaryEntry, setSummaryEntry] = useState<
    GroupSummaryEntry | null | undefined
  >(undefined);
  const [loading, setLoading] = useState(false);
  // An error belongs to the pair it happened on and is shown only there.
  const [errorState, setErrorState] = useState<{
    key: string;
    message: string;
  } | null>(null);
  const error = errorState?.key === pairKey ? errorState.message : null;
  const clearError = useCallback(
    (key: string) => setErrorState((prev) => (prev?.key === key ? null : prev)),
    []
  );
  // Pairs whose "Run now" request is still being sent.
  const [triggeringKeys, setTriggeringKeys] = useState<ReadonlySet<string>>(
    () => new Set()
  );
  // Last known server run status, per pair.
  const [statusByKey, setStatusByKey] = useState<
    Record<string, RunState | null>
  >({});
  const serverStatus = statusByKey[pairKey] ?? null;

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
        setLoading(false);
        return;
      }
      // A first load shows "Loading…", not the previous tab's results.
      if (!force) setEntry(undefined);
      setLoading(true);
      clearError(cacheKey);
      api
        .groupOutput(selectedAccountId, activeGroupId)
        .then((output) => {
          outputCacheRef.current.set(cacheKey, output);
          if (currentPairRef.current === cacheKey) setEntry(output);
        })
        .catch((err) => {
          if (currentPairRef.current !== cacheKey) return;
          setEntry(null);
          // The account itself is gone: the Account page says so instead.
          // Any other 404 just means no output yet.
          if (reportAccountNotFound(err)) return;
          if (err.status !== 404) {
            setErrorState({
              key: cacheKey,
              message: err.message ?? 'Failed to load research output',
            });
          }
        })
        .finally(() => {
          if (currentPairRef.current === cacheKey) setLoading(false);
        });
    },
    [activeGroupId, selectedAccountId, clearError, reportAccountNotFound]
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
      if (!force) setSummaryEntry(undefined);
      api
        .groupSummary(selectedAccountId, activeGroupId)
        .then((summary) => {
          summaryCacheRef.current.set(cacheKey, summary);
          if (currentPairRef.current === cacheKey) setSummaryEntry(summary);
        })
        .catch(() => {
          if (currentPairRef.current === cacheKey) setSummaryEntry(null);
        });
    },
    [activeGroupId, selectedAccountId]
  );

  useEffect(() => {
    loadOutput();
    loadSummary();
  }, [loadOutput, loadSummary]);

  // Scoped status polling for the open (account, area) pair: re-poll every
  // 8s while a run is in progress, plus a bounded watch after a manual
  // trigger so fast runs — done before any poll observes "running" — still
  // refresh the page without tab switching. The watch is kept per pair, so
  // leaving a tab mid-run and coming back resumes it.
  const pollTimerRef = useRef<ReturnType<typeof setTimeout>>(undefined);
  const prevStatusRef = useRef<string | null | undefined>(undefined);
  const triggerWatchRef = useRef<
    Map<string, { baseline: string | null; polls: number }>
  >(new Map());

  const pollStatus = useCallback(async () => {
    if (!selectedAccountId || !activeGroupId) return;
    const callKey = `${selectedAccountId}::${activeGroupId}`;
    const pollAgain = () => {
      // Only one timer at a time, even if two polls overlap.
      clearTimeout(pollTimerRef.current);
      pollTimerRef.current = setTimeout(() => {
        void pollStatus();
      }, RUNNING_POLL_INTERVAL_MS);
    };
    try {
      const state = await api.groupStatus(selectedAccountId, activeGroupId);
      if (currentPairRef.current !== callKey) return;
      const wasRunning = prevStatusRef.current === 'running';
      prevStatusRef.current = state?.last_run_status ?? null;
      setStatusByKey((prev) => ({ ...prev, [callKey]: state }));
      if (state?.last_run_status === 'running') {
        pollAgain();
        return;
      }
      const watch = triggerWatchRef.current.get(callKey);
      if (watch) {
        const ts = state?.last_run_timestamp ?? null;
        const fresh = !!ts && (!watch.baseline || ts > watch.baseline);
        watch.polls += 1;
        if (wasRunning || fresh) {
          triggerWatchRef.current.delete(callKey);
          loadOutput(true);
          loadSummary(true);
        } else if (watch.polls < TRIGGER_WATCH_MAX_POLLS) {
          pollAgain();
        } else {
          triggerWatchRef.current.delete(callKey);
        }
      }
    } catch (err) {
      // Status fetch failed — don't crash, just stop polling (or, if the
      // account itself is gone, let the Account page say so).
      reportAccountNotFound(err);
    }
  }, [
    selectedAccountId,
    activeGroupId,
    loadOutput,
    loadSummary,
    reportAccountNotFound,
  ]);

  useEffect(() => {
    prevStatusRef.current = undefined;
    void pollStatus();
    return () => clearTimeout(pollTimerRef.current);
  }, [selectedAccountId, activeGroupId, pollStatus]);

  const isRunning =
    triggeringKeys.has(pairKey) || serverStatus?.last_run_status === 'running';
  // While "Loading research output…" shows, it is the only thing under the
  // area tabs: the area's card (title, last run, Run now), errors and summary
  // appear once the output has loaded. A run in progress keeps them, so its
  // Running… button and status stay visible.
  const outputLoading = loading || entry === undefined;
  const showAreaContent = isRunning || !outputLoading;

  async function runNow() {
    if (!selectedAccountId || !activeGroupId) return;
    // Captured now: if the user switches tabs while this runs, every update
    // below still goes to the tab that was clicked.
    const key = pairKey;
    const baseline =
      serverStatus?.last_run_timestamp ?? entry?.generated_at ?? null;
    setTriggeringKeys((prev) => new Set(prev).add(key));
    clearError(key);
    try {
      await api.runGroupForClient(activeGroupId, selectedAccountId);
      triggerWatchRef.current.set(key, { baseline, polls: 0 });
      // Check immediately so the status reflects the new run without
      // waiting for the next 8s cycle; the watch above keeps polling until
      // completion is confirmed. If the user has moved to another tab, the
      // watch resumes when they come back.
      if (currentPairRef.current === key) await pollStatus();
    } catch (err) {
      triggerWatchRef.current.delete(key);
      if (reportAccountNotFound(err)) return;
      setErrorState({
        key,
        message:
          err instanceof Error ? err.message : 'Failed to trigger research run',
      });
    } finally {
      setTriggeringKeys((prev) => {
        const next = new Set(prev);
        next.delete(key);
        return next;
      });
    }
  }

  if (!selectedAccountId) {
    return (
      <p className="text-sm text-gray-500">
        Select a client to view research insights.
      </p>
    );
  }

  if (groupsPending) {
    return <CenteredLoading label="Loading requirement groups…" />;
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
                onClick={() => selectTab('intelligence')}
              >
                Intelligence
              </AccountTab>
              <AccountTab
                active={activeTab === 'insights'}
                onClick={() => selectTab('insights')}
              >
                Insights
              </AccountTab>
              <AccountTab
                active={activeTab === 'opportunities'}
                onClick={() => selectTab('opportunities')}
              >
                Opportunities
              </AccountTab>
              <AccountTab
                active={activeTab === 'contacts'}
                onClick={() => selectTab('contacts')}
              >
                Contacts
              </AccountTab>
              <AccountTab
                active={activeTab === 'documents'}
                onClick={() => selectTab('documents')}
              >
                Documents
              </AccountTab>
              <AccountTab
                active={activeTab === 'notes'}
                onClick={() => selectTab('notes')}
              >
                Notes
              </AccountTab>
            </div>
          }
        />

        {activeTab === 'insights' ? (
          <div key="insights" role="tabpanel" className="animate-tab-in">
            <AccountInsights
              key={selectedAccountId}
              accountId={selectedAccountId}
              linkedInsightId={linkedInsightId}
              onLinkedInsightOpen={openLinkedInsight}
              onLinkedInsightClose={closeLinkedInsight}
            />
          </div>
        ) : activeTab === 'opportunities' ? (
          <div key="opportunities" role="tabpanel" className="animate-tab-in">
            <AccountOpportunities
              key={selectedAccountId}
              accountId={selectedAccountId}
            />
          </div>
        ) : activeTab === 'contacts' ? (
          <div key="contacts" role="tabpanel" className="animate-tab-in">
            <AccountContacts
              key={selectedAccountId}
              accountId={selectedAccountId}
            />
          </div>
        ) : activeTab === 'documents' ? (
          <div key="documents" role="tabpanel" className="animate-tab-in">
            <AccountDocuments
              key={selectedAccountId}
              accountId={selectedAccountId}
              accountName={selectedAccountName ?? 'this account'}
            />
          </div>
        ) : activeTab === 'notes' ? (
          <div key="notes" role="tabpanel" className="animate-tab-in">
            <AccountNotes
              key={selectedAccountId}
              accountId={selectedAccountId}
            />
          </div>
        ) : (
          <div
            key="intelligence"
            role="tabpanel"
            className="animate-tab-in space-y-5 rounded-2xl border border-brand-100 bg-brand-50/30 p-4 sm:p-5"
          >
            <div
              role="tablist"
              aria-label="Research areas within Intelligence"
              className="flex gap-2 overflow-x-auto rounded-xl border border-gray-200 bg-white p-1.5"
            >
              {groups.map((g) => (
                <button
                  key={g.research_group_id}
                  onClick={() =>
                    setSearchParams({ group: g.research_group_id })
                  }
                  role="tab"
                  aria-selected={activeGroupId === g.research_group_id}
                  className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-medium transition-[color,background-color,box-shadow] duration-base ease-standard ${
                    activeGroupId === g.research_group_id
                      ? 'bg-brand-600 text-white shadow-card'
                      : 'text-gray-600 hover:bg-gray-100 hover:text-gray-900'
                  }`}
                >
                  {humanize(g.name)}
                </button>
              ))}
            </div>

            {/* Keyed by area: switching areas replays a short fade-in on
                everything below the area tabs instead of swapping it. */}
            <div
              key={activeGroupId}
              role="tabpanel"
              className="animate-tab-in space-y-5"
            >
              {showAreaContent && (
                <>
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
                              : // Not known yet while the output loads.
                                entry === undefined
                                ? 'Checking last run…'
                                : 'Never run for this account'}
                        </span>
                      </div>
                    </div>
                    {canRunNow && (
                      <button
                        type="button"
                        onClick={runNow}
                        disabled={isRunning}
                        aria-busy={isRunning}
                        className="flex items-center gap-2 rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white shadow-card transition-[background-color,box-shadow,opacity,translate] duration-fast ease-standard hover:bg-brand-700 hover:shadow-raised active:bg-brand-800 disabled:cursor-not-allowed disabled:opacity-60 disabled:shadow-none disabled:hover:bg-brand-600"
                      >
                        {isRunning ? (
                          <Loader2
                            size={16}
                            className="animate-spin"
                            aria-hidden="true"
                          />
                        ) : (
                          <PlayCircle size={16} aria-hidden="true" />
                        )}
                        {isRunning ? 'Running…' : 'Run now'}
                      </button>
                    )}
                  </div>

                  {error && (
                    <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                      {error}
                    </div>
                  )}

                  {summaryEntry !== undefined && (
                    <div className="rise-in">
                      <SummaryPanel entry={summaryEntry} />
                    </div>
                  )}
                </>
              )}

              {/* A run in progress (same state as the button): say so where
                  the results will appear, instead of showing "No research
                  findings yet" or only the button's spinner. */}
              {isRunning && (
                <div
                  role="status"
                  className="rise-in flex flex-col items-center gap-3 rounded-xl border border-brand-100 bg-white px-6 py-10 text-center"
                >
                  <Loader2
                    className="h-6 w-6 animate-spin text-brand-600"
                    aria-hidden="true"
                  />
                  <p className="text-sm font-medium text-gray-900">
                    Running research
                    {activeGroup ? ` for ${humanize(activeGroup.name)}` : ''}…
                  </p>
                  <p className="max-w-md text-sm text-gray-500">
                    This can take a few minutes. New results will appear here
                    when the run finishes, and you can leave this page in the
                    meantime.
                  </p>
                </div>
              )}

              {!isRunning && outputLoading && (
                <CenteredLoading label="Loading research output…" />
              )}

              {!loading &&
                entry !== undefined &&
                (cards.length === 0 ? (
                  !isRunning && (
                    <p className="text-sm text-gray-500">
                      No research findings yet for this account and requirement
                      group.
                    </p>
                  )
                ) : (
                  <div
                    // Cards rise in one after another, like the Insights
                    // list. Previous results stay readable, faded, during a
                    // run.
                    className={`rise-in-stagger grid grid-cols-1 gap-4 transition-opacity ${
                      isRunning ? 'opacity-50' : ''
                    }`}
                  >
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
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={`-mb-px border-b-2 py-2 text-sm whitespace-nowrap transition-[color,border-color] duration-base ease-standard ${
        active
          ? 'border-brand-600 font-semibold text-gray-900'
          : 'border-transparent font-medium text-gray-500 hover:border-gray-300 hover:text-gray-900'
      }`}
    >
      {children}
    </button>
  );
}
