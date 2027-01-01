import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  Columns3,
  Expand,
  EyeOff,
  FileText,
  GripVertical,
  Loader2,
  Pencil,
  RefreshCw,
  Search,
  Trash2,
  UserPlus,
  UserRound,
  Users,
  X,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from '~/prototype/router';

import { accountViewSignalsApi } from '~/api/accountViewSignals';
import {
  accountsWithSignalsApi,
  accountViewsApi,
  type AccountViewSummary,
} from '~/api/accountViews';
import {
  api,
  ApiError,
  type AccountSort,
  type ClientSummary,
} from '~/api/client';
import { fetchSignalDeepDiveQuery } from '~/api/deepDive';
import { myAccountsApi, type AccountSource } from '~/api/myAccounts';
import { personalSignalsApi, type PersonalSignal } from '~/api/personalSignals';
import { personalSignalsFromRows } from '~/api/personalSignalsMapping';
import {
  resolveCellMeta,
  signalRefreshApi,
  type SignalRefreshResult,
} from '~/api/signalRefresh';
import {
  columnOrderByTitle,
  columnOrderUpdates,
  groupSignals,
  moveColumn as moveColumnInOrder,
  signalText,
  signalTypeLabel,
  signalColumnsApi,
  type AccountSignal,
} from '~/api/signals';
import { standardColumnPreferencesApi } from '~/api/standardColumnPreferences';
import { AccountLogo } from '~/components/AccountLogo';
import { CitedText } from '~/components/CitedText';
import { PageLoadingVeil } from '~/components/PageLoadingVeil';
import { AddAccountsDialog } from '~/components/accounts/AddAccountsDialog';
import {
  AddAccountsMenu,
  type AddAccountsFlow,
} from '~/components/accounts/AddAccountsMenu';
import { AllSourcesFilter } from '~/components/accounts/AllSourcesFilter';
import { CreateViewDialog } from '~/components/accounts/CreateViewDialog';
import { CustomAccountsDialog } from '~/components/accounts/CustomAccountsDialog';
import { ManageViewAccountsDialog } from '~/components/accounts/ManageViewAccountsDialog';
import { RenameViewDialog } from '~/components/accounts/RenameViewDialog';
import { SortMenu } from '~/components/accounts/SortMenu';
import { ViewSwitcher } from '~/components/accounts/ViewSwitcher';
import {
  readAccountsPageMemory,
  setAccountsPageMemory,
  useAccountsPageMemory,
} from '~/components/accounts/accountsPageMemory';
import {
  ACCOUNT_COL_MIN_WIDTH,
  CHECKBOX_COL_WIDTH,
  accountsTableWidths,
} from '~/components/accounts/tableColumnWidths';
import { useAccountViews } from '~/components/accounts/useAccountViews';
import { ConfirmDialog } from '~/components/admin/ConfirmDialog';
import { Sheet } from '~/components/admin/Sheet';
import { Toaster } from '~/components/admin/Toasts';
import { toast } from '~/components/admin/toast';
import { ColumnHeaderMenu } from '~/components/columns/ColumnHeaderMenu';
import { ColumnsManager } from '~/components/columns/ColumnsManager';
import { SignalGenerationBadge } from '~/components/columns/SignalGenerationBadge';
import { SignalGenerationGroupBanner } from '~/components/columns/SignalGenerationGroupBanner';
import {
  signalGenerationTracker,
  useSignalGeneration,
  type SignalGenerationGroup,
} from '~/components/columns/signalGenerationTracker';
import {
  columnKey,
  useViewColumns,
  type ColumnKind,
} from '~/components/columns/useViewColumns';
import { DeepDiveButton } from '~/components/deepDive/DeepDiveButton';
import { useDeepDive } from '~/components/deepDive/useDeepDive';
import { SignalSubscriptionBell } from '~/components/notifications/SignalSubscriptionBell';
import { useStandardSubscriptions } from '~/components/notifications/useStandardSubscriptions';
import { Pagination } from '~/components/pagination/Pagination';
import { SMART_COLUMNS_REFRESHED_EVENT } from '~/prototype/events';
import { useIsSchedulingAdmin } from '~/utils/adminRole';
import { isInCitationTooltip } from '~/utils/citationLink';
import { extractCitations, labelSources } from '~/utils/citations';

const PAGE_SIZE = 20;
const SEARCH_DEBOUNCE_MS = 300;

// How an account got into this user's view (account_memberships.source) —
// a small colored dot on its row so that's visible at a glance. 'territory'
// only shows up here if the user re-added it after removing it (it's
// otherwise the unmarked default), and an admin's implicit "every known
// account" default has no source at all (nothing rendered).
const SOURCE_DOT: Record<string, { color: string; label: string }> = {
  territory: { color: 'bg-slate-400', label: 'Added from your territory' },
  all: { color: 'bg-sky-400', label: 'Added from Salesforce' },
  additional: {
    color: 'bg-amber-400',
    label: 'Added from Custom accounts',
  },
};

// The generate endpoints cap account_ids at 100 per request
// (SignalRefreshRequest.account_ids, backend-enforced) — a whole-column
// refresh covers every account in scope, which can exceed that, so it's
// split into REFRESH_BATCH_SIZE-sized batches sent concurrently rather
// than one oversized request the backend would reject outright.
export const REFRESH_BATCH_SIZE = 100;

export function chunk<T>(items: T[], size: number): T[][] {
  const batches: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    batches.push(items.slice(i, i + size));
  }
  return batches;
}

interface AccountsPageData {
  items: ClientSummary[];
  total: number;
  signals: AccountSignal[];
}

// Cached under ['accountsPage', viewId, page, search, sort, source] —
// revisiting a page/view/filter combo already seen this session reads from
// cache instantly instead of refetching (see reloadAccounts/refetchSignals/
// saveColumnOrder below for how writes patch this same cache). Exported so
// main.tsx can prefetch the default view's first page right after login.
export function accountsPageQueryKey(
  viewId: string | null,
  page: number,
  search: string,
  sort: AccountSort | null,
  source: AccountSource | null
) {
  return ['accountsPage', viewId, page, search, sort, source] as const;
}

export async function fetchAccountsPageData(
  viewId: string | null,
  page: number,
  search: string,
  sort: AccountSort | null,
  source: AccountSource | null
): Promise<AccountsPageData> {
  const pageArgs = {
    limit: PAGE_SIZE,
    offset: (page - 1) * PAGE_SIZE,
    search: search ? search : undefined,
    sort: sort ?? undefined,
    source: source ?? undefined,
  };
  // A saved view collapses accounts + this page's own signal columns into
  // one request (its own column configuration, not the global per-user
  // one — see accountViewSignalsApi's docstring); "All accounts" does the
  // same via accountsWithSignalsApi.
  const pageData = viewId
    ? await accountViewsApi.listViewAccountsWithSignals(viewId, pageArgs)
    : await accountsWithSignalsApi.list(pageArgs);
  return {
    items: pageData.items,
    total: pageData.total,
    signals: Array.isArray(pageData.signals) ? pageData.signals : [],
  };
}

export function Accounts() {
  const navigate = useNavigate();
  const isAdmin = useIsSchedulingAdmin();
  // Search, sort, filter, page, view and selection live in
  // accountsPageMemory, so leaving the page and coming back shows it exactly
  // as the user left it.
  const [query, setQuery] = useAccountsPageMemory('query', '');
  const [debouncedQuery, setDebouncedQuery] = useAccountsPageMemory(
    'debouncedQuery',
    ''
  );
  // "Sort"/"All Sources" controls — both server-side (GET /accounts' sort/
  // source query params), so they're correct across every page, not just
  // the one currently loaded.
  const [sortOrder, setSortOrder] = useAccountsPageMemory<AccountSort | null>(
    'sortOrder',
    null
  );
  const [sourceFilter, setSourceFilter] =
    useAccountsPageMemory<AccountSource | null>('sourceFilter', null);
  const [page, setPage] = useAccountsPageMemory('page', 1);
  const queryClient = useQueryClient();
  const [signalDialog, setSignalDialog] = useState<{
    accountId: string;
    name: string;
    type: string;
    items: AccountSignal[];
    anchorEl?: HTMLElement | null;
    anchor: { top: number; bottom: number; left: number; right: number };
  } | null>(null);
  // Bumped by every signals fetch so only the newest result is applied.
  const signalsRequestRef = useRef(0);
  // Invalidates every cached accountsPage entry (every page/view/filter
  // combo this session has touched, not just the current one) — used
  // after adding or removing an account from the user's view, since that
  // can change totals/membership for more than just the page on screen.
  const reloadAccounts = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ['accountsPage'] });
  }, [queryClient]);

  // Saved "views" of this page — null means the main "All accounts" view
  // (unchanged, GET /accounts); a view_id restricts the same table to that
  // view's own subset (GET /account-views/{id}/accounts) instead. Signals,
  // subscriptions, etc. are untouched by this — a view is purely a saved
  // filter over the same per-account data.
  const accountViews = useAccountViews();
  const [activeViewId, setActiveViewId] = useAccountsPageMemory<string | null>(
    'activeViewId',
    null
  );
  const activeView = activeViewId
    ? (accountViews.items.find((v) => v.view_id === activeViewId) ?? null)
    : null;
  function selectView(viewId: string | null) {
    setActiveViewId(viewId);
    setPage(1);
  }
  function changeSort(sort: AccountSort | null) {
    setSortOrder(sort);
    setPage(1);
  }
  function changeSourceFilter(source: AccountSource | null) {
    setSourceFilter(source);
    setPage(1);
  }
  // Apply the user's chosen "opens by default" view exactly once per session,
  // the first time it's known — never again, so it doesn't fight a manual
  // switch made afterward (including after leaving the page and returning,
  // or a reload() triggered by creating/renaming/deleting a view).
  useEffect(() => {
    if (
      readAccountsPageMemory<boolean>('appliedDefaultView') ||
      !accountViews.defaultResolved
    ) {
      return;
    }
    setAccountsPageMemory('appliedDefaultView', true);
    if (accountViews.defaultViewId) setActiveViewId(accountViews.defaultViewId);
  }, [
    accountViews.defaultResolved,
    accountViews.defaultViewId,
    setActiveViewId,
  ]);
  const [creatingView, setCreatingView] = useState(false);
  const [renamingView, setRenamingView] = useState<AccountViewSummary | null>(
    null
  );
  const [renameViewBusy, setRenameViewBusy] = useState(false);
  const [deletingView, setDeletingView] = useState<AccountViewSummary | null>(
    null
  );
  const [deleteViewBusy, setDeleteViewBusy] = useState(false);

  async function submitRenameView(name: string) {
    if (!renamingView) return;
    setRenameViewBusy(true);
    try {
      await accountViewsApi.renameView(renamingView.view_id, name);
      accountViews.reload();
      setRenamingView(null);
    } catch (err) {
      toast.error("Couldn't rename this view", {
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setRenameViewBusy(false);
    }
  }

  // The small dot on a saved view's row — clicking it makes that view open
  // by default the next time the app is opened; clicking an already-default
  // view's dot clears it, reverting to "All accounts" (which can never
  // itself be set as the default — it's always the fallback).
  async function toggleDefaultView(view: AccountViewSummary) {
    const nextDefault =
      accountViews.defaultViewId === view.view_id ? null : view.view_id;
    try {
      await accountViews.setDefault(nextDefault);
    } catch (err) {
      toast.error("Couldn't update your default view", {
        description: err instanceof Error ? err.message : undefined,
      });
    }
  }

  async function confirmDeleteView() {
    if (!deletingView) return;
    setDeleteViewBusy(true);
    try {
      await accountViewsApi.deleteView(deletingView.view_id);
      if (activeViewId === deletingView.view_id) selectView(null);
      accountViews.reload();
      setDeletingView(null);
    } catch (err) {
      toast.error("Couldn't delete this view", {
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setDeleteViewBusy(false);
    }
  }

  // Debounce the search box — the query filters server-side across the
  // full account base, and a new search always restarts from page 1.
  // (Only when it actually changed: coming back to the page must keep the
  // page the user was on.)
  useEffect(() => {
    const id = setTimeout(() => {
      const next = query.trim();
      if (next === readAccountsPageMemory<string>('debouncedQuery')) return;
      setDebouncedQuery(next);
      setPage(1);
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(id);
  }, [query, setDebouncedQuery, setPage]);

  // Wait until the default-view preference is known before fetching —
  // otherwise this would fetch "All accounts" first and then flash over to
  // the actual default a moment later. A page/view/filter combo already
  // seen this session (or prefetched right after login, see main.tsx)
  // loads instantly instead of refetching.
  const accountsPageKey = useMemo(
    () =>
      accountsPageQueryKey(
        activeViewId,
        page,
        debouncedQuery,
        sortOrder,
        sourceFilter
      ),
    [activeViewId, page, debouncedQuery, sortOrder, sourceFilter]
  );
  const accountsPageQuery = useQuery({
    queryKey: accountsPageKey,
    queryFn: () =>
      fetchAccountsPageData(
        activeViewId,
        page,
        debouncedQuery,
        sortOrder,
        sourceFilter
      ),
    enabled: accountViews.defaultResolved,
  });
  const pageItems = useMemo(
    () => accountsPageQuery.data?.items ?? [],
    [accountsPageQuery.data]
  );
  const total = accountsPageQuery.data?.total ?? 0;
  const signals = accountsPageQuery.data?.signals;
  const loading = accountsPageQuery.isPending;
  const error = accountsPageQuery.error
    ? accountsPageQuery.error instanceof Error
      ? accountsPageQuery.error.message
      : 'Failed to load accounts'
    : null;
  // Writes this page's signals into its cache entry (column changes,
  // refreshes, reorders) instead of re-fetching the whole page.
  const setSignals = useCallback(
    (update: (prev: AccountSignal[]) => AccountSignal[]) => {
      queryClient.setQueryData<AccountsPageData>(accountsPageKey, (prev) =>
        prev ? { ...prev, signals: update(prev.signals) } : prev
      );
    },
    [queryClient, accountsPageKey]
  );

  // Reload just this page's signals (no accounts refetch, no skeleton) —
  // used after the user shows, creates or edits a smart column.
  const pageItemsRef = useRef(pageItems);
  pageItemsRef.current = pageItems;
  // silent: no error toast (background refreshes while a column generates).
  // A saved view reads its own signal columns (GET /account-views/{id}/
  // signals); "All accounts" reads the caller's global ones.
  const refetchSignals = useCallback(
    (opts?: { silent?: boolean }): Promise<void> => {
      const ids = pageItemsRef.current.map((c) => c.account_id);
      if (ids.length === 0) return Promise.resolve();
      const requestId = ++signalsRequestRef.current;
      const request = activeViewId
        ? accountViewSignalsApi.listSignals(activeViewId, ids)
        : signalColumnsApi.list(ids);
      return request
        .then((sigs) => {
          if (requestId !== signalsRequestRef.current) return;
          setSignals(() => (Array.isArray(sigs) ? sigs : []));
        })
        .catch((err) => {
          if (requestId !== signalsRequestRef.current || opts?.silent) return;
          toast.error("Couldn't refresh the accounts table", {
            description: err instanceof Error ? err.message : undefined,
          });
        });
    },
    [activeViewId, setSignals]
  );

  // Smart columns generating right after being created, re-prompted or
  // refreshed (see signalGenerationTracker). Each time more accounts
  // finish, reload this page's signals so their results fill in.
  const generation = useSignalGeneration();

  // Width of the table's scroll box — the Account column's width follows
  // it (see tableColumnWidths). A callback ref: the box only exists while
  // there are rows to show.
  const [tableBoxWidth, setTableBoxWidth] = useState(0);
  const tableBoxObserverRef = useRef<ResizeObserver | null>(null);
  const tableBoxRef = useCallback((el: HTMLDivElement | null) => {
    tableBoxObserverRef.current?.disconnect();
    tableBoxObserverRef.current = null;
    if (!el) return;
    setTableBoxWidth(el.clientWidth);
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => setTableBoxWidth(el.clientWidth));
    observer.observe(el);
    tableBoxObserverRef.current = observer;
  }, []);
  const generatingByTitle = useMemo(
    () => new Map(generation.jobs.map((j) => [j.title, j])),
    [generation.jobs]
  );
  // The latest progress-driven signals refetch — a finished refresh keeps
  // its cells "Refreshing" until this lands, so the new output is on screen
  // before Expand / Refresh come back.
  const signalsRefetchRef = useRef<Promise<void>>(Promise.resolve());
  useEffect(() => {
    if (generation.progress <= 0) return;
    signalsRefetchRef.current = refetchSignals({ silent: true });
    // Other cached pages/views may hold the same accounts' old signals:
    // mark them old (no request now), so revisiting one reloads it.
    void queryClient.invalidateQueries({
      queryKey: ['accountsPage'],
      refetchType: 'none',
    });
  }, [generation.progress, refetchSignals, queryClient]);

  // Prototype-only: the top bar's "Refresh smart columns" finished — reload
  // this page's signals and mark other cached pages old.
  useEffect(() => {
    const onRefreshed = () => {
      void refetchSignals({ silent: true });
      void queryClient.invalidateQueries({
        queryKey: ['accountsPage'],
        refetchType: 'none',
      });
    };
    window.addEventListener(SMART_COLUMNS_REFRESHED_EVENT, onRefreshed);
    return () => window.removeEventListener(SMART_COLUMNS_REFRESHED_EVENT, onRefreshed);
  }, [refetchSignals, queryClient]);

  // Cell / row / column refreshes still running (from the tracker, so they
  // survive leaving and returning to the page), plus ones that just ended
  // and are waiting for their final signals refetch.
  const previousGroupsRef = useRef(generation.groups);
  const [settlingGroups, setSettlingGroups] = useState<
    readonly SignalGenerationGroup[]
  >([]);
  useEffect(() => {
    const previous = previousGroupsRef.current;
    previousGroupsRef.current = generation.groups;
    const active = new Set(generation.groups.map((g) => g.groupId));
    const ended = previous.filter((g) => g.scope && !active.has(g.groupId));
    if (ended.length === 0) return;
    setSettlingGroups((prev) => [...prev, ...ended]);
    void signalsRefetchRef.current.then(() =>
      setSettlingGroups((prev) => prev.filter((g) => !ended.includes(g)))
    );
  }, [generation.groups]);
  const refreshScopes = useMemo(
    () =>
      [...generation.groups, ...settlingGroups].flatMap((g) =>
        g.scope ? [g.scope] : []
      ),
    [generation.groups, settlingGroups]
  );

  // The user's own (personal) smart columns — created/edited in the
  // Columns panel.
  const personalByTitle = useMemo(
    () => personalSignalsFromRows(signals ?? []),
    [signals]
  );
  // Full customization of standard + personal smart columns, merged into
  // one list — "All accounts" or any saved view alike (Columns panel).
  // Email-notification bells for every signed-in user, admins included —
  // each user only ever changes their own subscriptions.
  const subscriptions = useStandardSubscriptions();
  const viewColumns = useViewColumns({
    viewId: activeViewId,
    signals: signals ?? [],
    personalByTitle,
    refetchSignals,
    refetchSubscriptions: subscriptions.reload,
  });

  // Drag-and-drop reorder: the order the user just chose, shown right away
  // while it saves; cleared once the refetched signals carry it.
  const [orderOverride, setOrderOverride] = useState<readonly string[] | null>(
    null
  );
  // The table's column set comes from this scope's own preferences
  // (viewColumns.visibleColumns), never from which accounts happen to have
  // a signal row — an account with zero generated data for every column
  // (e.g. a brand-new custom account) must not hide those columns for
  // every other account once it's the only one left on the page.
  const columns = useMemo(() => {
    const base = viewColumns.visibleColumns;
    if (!orderOverride) return base;
    const inBase = new Set(base);
    const chosen = orderOverride.filter((t) => inBase.has(t));
    const chosenSet = new Set(chosen);
    return [...chosen, ...base.filter((t) => !chosenSet.has(t))];
  }, [viewColumns.visibleColumns, orderOverride]);
  const byAccount = useMemo(() => groupSignals(signals ?? []), [signals]);
  const tableWidths = useMemo(
    () => accountsTableWidths(tableBoxWidth, columns.length),
    [tableBoxWidth, columns.length]
  );

  const [signalsPanel, setSignalsPanel] = useState<{
    open: boolean;
    editing: PersonalSignal | null;
  }>({ open: false, editing: null });

  // Add/remove accounts from this user's own view — doesn't delete the
  // account, just hides it (and everything scoped to it) from this user.
  // Removal is row-selection-driven: hover a row's number to reveal its
  // checkbox, select one or more, then remove them all from the bar that
  // appears above the table — no per-row delete affordance in the cell.
  const [addAccountsFlow, setAddAccountsFlow] =
    useState<AddAccountsFlow | null>(null);
  const [managingViewAccounts, setManagingViewAccounts] = useState(false);
  const [rowSelection, setRowSelection] = useAccountsPageMemory<Set<string>>(
    'rowSelection',
    new Set()
  );
  const [bulkRemoveOpen, setBulkRemoveOpen] = useState(false);
  const [bulkRemoving, setBulkRemoving] = useState(false);
  // On-demand signal refresh (row/multi-row select, or a single cell) —
  // every refresh re-runs signal generation and spends tokens, but the
  // backend endpoints are user-level (no admin role required), so any
  // signed-in user can trigger these.
  // In memory too: a row refresh still starting when the user left shows
  // as starting on return (and clears the selection once it has started).
  const [bulkRefreshing, setBulkRefreshing] = useAccountsPageMemory(
    'bulkRefreshing',
    false
  );
  // Cell-level refresh — keyed `${accountId}::${title}` so two different
  // cells can be in flight independently.
  const [refreshingCells, setRefreshingCells] = useState<Set<string>>(
    new Set()
  );
  // A cell is refreshing from the click until its new output is on screen:
  // its own request in flight, or any running cell / row / column refresh
  // that covers it (Expand and Refresh stay hidden meanwhile).
  const isCellRefreshing = (accountId: string, title: string) =>
    refreshingCells.has(`${accountId}::${title}`) ||
    refreshScopes.some(
      (s) =>
        (s.accountIds === null || s.accountIds.includes(accountId)) &&
        (s.titles === null || s.titles.includes(title))
    );
  /** Every signal of this row is already being regenerated. */
  const isRowRefreshing = (accountId: string) =>
    refreshScopes.some(
      (s) =>
        s.titles === null &&
        (s.accountIds === null || s.accountIds.includes(accountId))
    );
  /** This whole column is already being regenerated. */
  const isColumnRefreshing = (title: string) =>
    refreshScopes.some(
      (s) =>
        s.accountIds === null && s.titles !== null && s.titles.includes(title)
    );
  // Whole-column refresh (from a column header's kebab menu) — every
  // account currently in scope (the active view, or every visible account
  // for "All accounts"), not just the current page or a selection.
  const [columnRefreshTarget, setColumnRefreshTarget] = useState<{
    kind: ColumnKind;
    id: number;
    /** Display label. */
    title: string;
    /** Raw signal title — the table's column key. */
    columnKey: string;
  } | null>(null);
  const [columnRefreshBusy, setColumnRefreshBusy] = useState(false);

  // A fresh page/search/reload/view/sort/filter invalidates which rows are
  // even on screen.
  // (Compared with what the selection was made on — not on mount, so
  // coming back to the page keeps it.)
  useEffect(() => {
    const context = JSON.stringify([
      page,
      debouncedQuery,
      activeViewId,
      sortOrder,
      sourceFilter,
    ]);
    if (readAccountsPageMemory<string>('selectionContext') === context) return;
    setAccountsPageMemory('selectionContext', context);
    setRowSelection(new Set());
  }, [
    page,
    debouncedQuery,
    activeViewId,
    sortOrder,
    sourceFilter,
    setRowSelection,
  ]);
  // A reload (e.g. after removing accounts) can drop rows: keep only the
  // selected ones still on this page.
  useEffect(() => {
    if (!accountsPageQuery.data) return;
    const onPage = new Set(
      accountsPageQuery.data.items.map((c) => c.account_id)
    );
    setRowSelection((prev) => {
      if ([...prev].every((id) => onPage.has(id))) return prev;
      return new Set([...prev].filter((id) => onPage.has(id)));
    });
  }, [accountsPageQuery.data, setRowSelection]);

  function toggleRow(accountId: string) {
    setRowSelection((prev) => {
      const next = new Set(prev);
      if (next.has(accountId)) next.delete(accountId);
      else next.add(accountId);
      return next;
    });
  }

  async function confirmBulkRefresh() {
    const selected = Array.from(rowSelection);
    if (selected.length === 0) return;
    // Rows whose every signal is already regenerating need no second run.
    const ids = selected.filter((id) => !isRowRefreshing(id));
    if (ids.length === 0) {
      toast.info(
        selected.length === 1
          ? 'This account is already refreshing'
          : 'These accounts are already refreshing'
      );
      return;
    }
    setBulkRefreshing(true);
    try {
      const [std, personal] = await Promise.allSettled([
        signalRefreshApi.standard(ids),
        signalRefreshApi.personal(ids),
      ]);
      const jobIds = [std, personal]
        .filter(
          (r): r is PromiseFulfilledResult<SignalRefreshResult> =>
            r.status === 'fulfilled'
        )
        .flatMap((r) => r.value.job_ids)
        .filter((id): id is string => !!id);
      setRowSelection(new Set());
      if (jobIds.length > 0) {
        const who =
          ids.length === 1
            ? (pageItemsRef.current.find((c) => c.account_id === ids[0])
                ?.hospital_name ?? '1 account')
            : `${ids.length} accounts`;
        signalGenerationTracker.trackGroup(
          jobIds,
          `${ids.length} account${ids.length === 1 ? '' : 's'}`,
          undefined,
          {
            copy: {
              running: `Refreshing all signals for ${who}`,
              done: `All signals refreshed for ${who}`,
            },
            scope: { accountIds: ids, titles: null },
          }
        );
      }
      if (std.status === 'rejected' || personal.status === 'rejected') {
        toast.error("Couldn't start refreshing some accounts' signals", {
          description: 'Accounts that did start will still finish refreshing.',
        });
      }
    } finally {
      setBulkRefreshing(false);
    }
  }

  // Refreshes one column for every account in the current scope (the
  // active view, or every visible account for "All accounts"), not just
  // the current page — the account_ids list needs collecting first since
  // the generate endpoints take an explicit list, not a scope.
  async function confirmColumnRefresh() {
    if (!columnRefreshTarget) return;
    const { kind, id, title, columnKey: columnTitle } = columnRefreshTarget;
    setColumnRefreshBusy(true);
    try {
      const accountIds = activeViewId
        ? await accountViewsApi.listAllAccountIds(activeViewId)
        : (await api.fetchAllClients()).map((c) => c.account_id);
      if (accountIds.length === 0) {
        toast.error(
          `No accounts to refresh in ${activeViewId ? (activeView?.name ?? 'this view') : 'All accounts'}`
        );
        return;
      }
      const batches = chunk(accountIds, REFRESH_BATCH_SIZE);
      const results = await Promise.allSettled(
        batches.map((batchIds) =>
          kind === 'standard'
            ? signalRefreshApi.standard(batchIds, id)
            : signalRefreshApi.personal(batchIds, id)
        )
      );
      const jobIds = results
        .filter(
          (r): r is PromiseFulfilledResult<SignalRefreshResult> =>
            r.status === 'fulfilled'
        )
        .flatMap((r) => r.value.job_ids)
        .filter((jobId): jobId is string => !!jobId);
      if (jobIds.length > 0) {
        const scopeName = activeViewId
          ? `every account in ${activeView?.name ?? 'this view'}`
          : 'all accounts';
        signalGenerationTracker.trackGroup(jobIds, title, undefined, {
          copy: {
            running: `Refreshing “${title}” for ${scopeName}`,
            done: `“${title}” refreshed for ${scopeName}`,
          },
          scope: { accountIds: null, titles: [columnTitle] },
        });
      }
      // Count accounts from the batches that actually went through (the
      // last batch may be smaller than REFRESH_BATCH_SIZE).
      const startedCount = results.reduce(
        (sum, r, i) =>
          r.status === 'fulfilled' ? sum + batches[i].length : sum,
        0
      );
      if (startedCount < accountIds.length) {
        toast.error(`Couldn't refresh “${title}” for every account`, {
          description: `${startedCount} of ${accountIds.length} accounts started refreshing.`,
        });
      } else {
        toast.success(
          `Refreshing “${title}” for ${accountIds.length} account${accountIds.length === 1 ? '' : 's'}`
        );
      }
      setColumnRefreshTarget(null);
    } catch (err) {
      toast.error(`Couldn't refresh “${title}”`, {
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setColumnRefreshBusy(false);
    }
  }

  async function confirmBulkRemove() {
    const ids = Array.from(rowSelection);
    const viewId = activeViewId;
    setBulkRemoving(true);
    try {
      const results = await Promise.allSettled(
        ids.map((id) =>
          viewId
            ? accountViewsApi.removeFromView(viewId, id)
            : myAccountsApi.remove(id)
        )
      );
      const failed = results.filter((r) => r.status === 'rejected').length;
      const succeeded = ids.length - failed;
      setBulkRemoveOpen(false);
      setRowSelection(new Set());
      reloadAccounts();
      if (viewId) accountViews.reload();
      if (failed === 0) {
        toast.success(
          succeeded === 1
            ? `Removed 1 account from ${viewId ? 'this view' : 'your view'}`
            : `Removed ${succeeded} accounts from ${viewId ? 'this view' : 'your view'}`,
          {
            description: viewId
              ? 'This only affects this view — the account is unchanged everywhere else.'
              : 'This only affects you — the accounts themselves are unchanged.',
          }
        );
      } else if (succeeded === 0) {
        toast.error("Couldn't remove these accounts");
      } else {
        toast.error(`Removed ${succeeded}, but ${failed} couldn't be removed`, {
          description: 'Select the rest and try again.',
        });
      }
    } finally {
      setBulkRemoving(false);
    }
  }
  // Standard column title -> its show/hide option (header ⋮ → Hide column).
  const standardOptionByTitle = useMemo(
    () =>
      new Map(
        viewColumns.options
          .filter((o) => o.kind === 'standard')
          .map((o) => [o.title, o])
      ),
    [viewColumns.options]
  );

  function refreshCell(accountId: string, title: string, accountName: string) {
    // Already regenerating (this cell, its row or its column): no second run.
    if (isCellRefreshing(accountId, title)) return;
    const meta = resolveCellMeta(title, personalByTitle, standardOptionByTitle);
    if (!meta) return;
    const key = `${accountId}::${title}`;
    setRefreshingCells((prev) => new Set(prev).add(key));
    const call = meta.isStandard
      ? signalRefreshApi.standard([accountId], meta.signalId)
      : signalRefreshApi.personal([accountId], meta.signalId);
    call
      .then((res) => {
        if (res.job_ids[0]) {
          const label = signalTypeLabel(title);
          signalGenerationTracker.trackGroup(res.job_ids, label, undefined, {
            copy: {
              running: `Refreshing “${label}” for ${accountName}`,
              done: `“${label}” refreshed for ${accountName}`,
            },
            scope: { accountIds: [accountId], titles: [title] },
          });
        }
      })
      .catch((err) => {
        toast.error(
          `Couldn't refresh “${signalTypeLabel(title)}” for ${accountName}`,
          {
            description: err instanceof Error ? err.message : undefined,
          }
        );
      })
      .finally(() => {
        setRefreshingCells((prev) => {
          const next = new Set(prev);
          next.delete(key);
          return next;
        });
      });
  }

  // ---- Column reordering (drag a header, or ⋮ → Move left / right) -------
  // Saved per user via each column's preference (column_order). The move
  // shows instantly; saves run in the background without touching the
  // headers (no disabled/re-enabled flash). Moves made while a save is in
  // flight are queued and saved next, computed from the order values the
  // server holds after the previous save.
  const signalsRef = useRef(signals);
  signalsRef.current = signals;
  const lookupRef = useRef({
    personalByTitle,
    standardOptionByTitle,
    activeViewId,
  });
  lookupRef.current = { personalByTitle, standardOptionByTitle, activeViewId };
  const desiredOrderRef = useRef<readonly string[] | null>(null);
  const savingOrderRef = useRef(false);

  const saveColumnOrder = async () => {
    if (savingOrderRef.current) return; // the running loop picks it up
    savingOrderRef.current = true;
    // Order values the server holds — kept in step with each successful save.
    const serverOrder = columnOrderByTitle(signalsRef.current ?? []);
    try {
      for (;;) {
        const target = desiredOrderRef.current;
        if (!target) break;
        const updates = columnOrderUpdates(target, serverOrder);
        const {
          personalByTitle: personal,
          standardOptionByTitle: standard,
          activeViewId: viewId,
        } = lookupRef.current;
        await Promise.all(
          updates.map(({ title, order }) => {
            const p = personal.get(title);
            if (p) {
              if (viewId) {
                return typeof p.signal_group_id === 'number'
                  ? accountViewSignalsApi.setPersonalColumnPreference(
                      viewId,
                      p.signal_group_id,
                      {
                        column_order: order,
                      }
                    )
                  : Promise.resolve();
              }
              return personalSignalsApi.setOrder(p.id, order);
            }
            const s = standard.get(title);
            if (s) {
              return viewId
                ? accountViewSignalsApi.setStandardColumnPreference(
                    viewId,
                    s.id,
                    {
                      column_order: order,
                    }
                  )
                : standardColumnPreferencesApi.setOrder(s.id, order);
            }
            return Promise.resolve();
          })
        );
        for (const { title, order } of updates) serverOrder.set(title, order);
        if (desiredOrderRef.current !== target) continue; // moved again
        // Saved: write the new order values into the loaded rows and drop
        // the override in the same render — the table doesn't change, and
        // no reload is needed.
        desiredOrderRef.current = null;
        setSignals((prev) =>
          prev.map((row) => {
            const order = serverOrder.get(row.signal_title);
            return order === undefined || row.column_order === order
              ? row
              : { ...row, column_order: order };
          })
        );
        setOrderOverride(null);
        break;
      }
    } catch (err) {
      // Some saves may have landed — reload so the table matches the server.
      desiredOrderRef.current = null;
      toast.error("Couldn't save the column order", {
        description: err instanceof Error ? err.message : undefined,
      });
      await refetchSignals();
      setOrderOverride(null);
    } finally {
      savingOrderRef.current = false;
    }
  };

  const reorderColumn = (
    from: string,
    to: string,
    place: 'before' | 'after'
  ) => {
    const next = moveColumnInOrder(columns, from, to, place);
    if (next === columns) return;
    setOrderOverride(next);
    desiredOrderRef.current = next;
    void saveColumnOrder();
  };

  const [dragging, setDragging] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<{
    title: string;
    place: 'before' | 'after';
  } | null>(null);
  const endDrag = () => {
    setDragging(null);
    setDropTarget(null);
  };

  // Column title -> its prompt, from the GET /personal-signals rows (every
  // row carries signal_prompt, standard and personal alike).
  const promptByTitle = useMemo(() => {
    const map = new Map<string, string>();
    for (const row of signals ?? []) {
      const prompt =
        typeof row.signal_prompt === 'string' ? row.signal_prompt.trim() : '';
      if (prompt && !map.has(row.signal_title)) {
        map.set(row.signal_title, prompt);
      }
    }
    return map;
  }, [signals]);
  // Header ⋮ → View instructions (read-only side panel).
  const [viewingPrompt, setViewingPrompt] = useState<{
    title: string;
    prompt: string;
    personal: PersonalSignal | null;
  } | null>(null);

  // Header ⋮ → Delete on a personal column: confirm, then delete.
  const [deletingPersonal, setDeletingPersonal] =
    useState<PersonalSignal | null>(null);
  const [deletingBusy, setDeletingBusy] = useState(false);
  async function deletePersonal(signal: PersonalSignal) {
    const label = signalTypeLabel(signal.signal_title);
    setDeletingBusy(true);
    try {
      await personalSignalsApi.delete(signal.id);
      toast.success(`Deleted “${label}”`, {
        description: 'It has been removed from your Accounts table.',
      });
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        toast.error('This smart column no longer exists');
      } else if (
        err instanceof ApiError &&
        (err.status === 401 || err.status === 403)
      ) {
        toast.error("You don't have access to delete this column");
      } else {
        toast.error(`Couldn't delete “${label}”`, {
          description: err instanceof Error ? err.message : undefined,
        });
        return;
      }
    } finally {
      setDeletingBusy(false);
      setDeletingPersonal(null);
    }
    refetchSignals();
    subscriptions.reload();
    // A personal column exists in every view: re-read every view's cached
    // column list, and mark other cached pages old (no request now).
    viewColumns.reload();
    void queryClient.invalidateQueries({
      queryKey: ['accountsPage'],
      refetchType: 'none',
    });
  }
  // A column gets a bell only when its title is in the subscriptions list,
  // so that list is reloaded whenever columns are created or deleted.
  const subscriptionByTitle = useMemo(
    () => new Map(subscriptions.items.map((item) => [item.key, item])),
    [subscriptions.items]
  );
  useEffect(() => {
    if (subscriptions.error) {
      toast.error("Couldn't load your email notification settings", {
        description: subscriptions.error,
        action: { label: 'Retry', onClick: subscriptions.reload },
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subscriptions.error]);

  // Rows follow server order (id ASC) — no client-side sort/filter, so the
  // page matches `GET /accounts` exactly.
  const rows = pageItems.map((c) => ({
    accountId: c.account_id,
    name: c.hospital_name,
    hasLogo: c.has_logo,
    source: c.source,
  }));

  const allRowsSelected =
    rows.length > 0 && rows.every((r) => rowSelection.has(r.accountId));

  function toggleAllRows() {
    setRowSelection((prev) => {
      const next = new Set(prev);
      if (allRowsSelected) rows.forEach((r) => next.delete(r.accountId));
      else rows.forEach((r) => next.add(r.accountId));
      return next;
    });
  }

  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const start = total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const end = Math.min(page * PAGE_SIZE, total);

  return (
    // Side gutter comes from Layout's <main> (16px), like every page; the
    // table cancels it (-mx-4) to span the full width. flex-1 makes the
    // page fill the screen, so the loading veil below covers all of it.
    <div aria-busy={loading} className="relative flex flex-1 flex-col gap-1">
      {/* Any load — the first one when landing on the page, and every
          refetch after it (view, source filter, sort, search, page): the
          whole page (toolbar, views and table) is veiled, with a spinner in
          the middle of the screen, until the rows arrive. It also blocks
          clicks, so nothing is changed mid-load. */}
      {loading && <PageLoadingVeil label="Loading accounts…" />}
      <div className="-mx-4 flex items-center justify-between gap-3 border-b border-gray-200 px-4 pb-1">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
          <div className="relative w-full max-w-xs">
            <Search
              size={14}
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-gray-400"
            />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search accounts…"
              aria-label="Search accounts"
              className="h-8 w-full rounded-lg border border-gray-300 bg-white pr-3 pl-8 text-xs text-gray-900 outline-hidden placeholder:text-gray-400 focus:border-brand-500"
            />
          </div>
          <AllSourcesFilter
            value={sourceFilter}
            isAdmin={isAdmin}
            onChange={changeSourceFilter}
          />
          <SortMenu value={sortOrder} onChange={changeSort} />
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            aria-haspopup="dialog"
            onClick={() => setSignalsPanel({ open: true, editing: null })}
            className="flex h-8 items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-2.5 text-xs font-medium text-gray-700 outline-hidden hover:bg-gray-50 focus-visible:ring-2 focus-visible:ring-brand-500"
          >
            <Columns3 size={14} aria-hidden="true" />
            Columns
          </button>
          {activeViewId === null ? (
            <AddAccountsMenu onSelect={setAddAccountsFlow} />
          ) : (
            <button
              type="button"
              aria-haspopup="dialog"
              onClick={() => setManagingViewAccounts(true)}
              className="flex h-8 items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-2.5 text-xs font-medium text-gray-700 outline-hidden hover:bg-gray-50 focus-visible:ring-2 focus-visible:ring-brand-500"
            >
              <UserPlus size={14} aria-hidden="true" />
              Manage accounts
            </button>
          )}
        </div>
      </div>

      {/* Views on the left; with rows selected, a compact selection bar on
          the right of the same row, so the table never moves down. */}
      <div className="flex min-h-7 items-center justify-between gap-3">
        <ViewSwitcher
          views={accountViews.items}
          activeViewId={activeViewId}
          defaultViewId={accountViews.defaultViewId}
          onSelect={selectView}
          onCreate={() => setCreatingView(true)}
          onRename={setRenamingView}
          onDelete={setDeletingView}
          onToggleDefault={(view) => void toggleDefaultView(view)}
          disabled={loading}
        />

        {rowSelection.size > 0 && (
          // One pill: count, then each action split by a thin divider —
          // sized to its content so labels never overlap or truncate.
          <div
            role="toolbar"
            aria-label="Selected accounts"
            className="flex h-9 shrink-0 animate-fade-in items-center rounded-lg border border-gray-200 bg-surface px-1 shadow-xs"
          >
            <span
              role="status"
              className="px-3 text-sm font-medium whitespace-nowrap text-brand-600 tabular-nums"
            >
              {rowSelection.size} {rowSelection.size === 1 ? 'row' : 'rows'}{' '}
              selected
            </span>
            <span
              aria-hidden="true"
              className="h-5 w-px shrink-0 bg-gray-200"
            />
            {/* Regenerates every signal column for the selected accounts
                (POST /standard-signals/generate + /personal-signals/generate). */}
            <button
              type="button"
              disabled={bulkRefreshing}
              onClick={() => void confirmBulkRefresh()}
              title="Regenerate every signal column for the selected accounts"
              className="mx-1 flex h-7 items-center gap-1.5 rounded-md px-3 text-sm font-medium whitespace-nowrap text-gray-700 outline-hidden hover:bg-gray-100 hover:text-gray-900 focus-visible:ring-2 focus-visible:ring-brand-500 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {bulkRefreshing ? (
                <Loader2
                  size={14}
                  className="animate-spin"
                  aria-hidden="true"
                />
              ) : (
                <RefreshCw size={14} aria-hidden="true" />
              )}
              Refresh rows
            </button>
            <span
              aria-hidden="true"
              className="h-5 w-px shrink-0 bg-gray-200"
            />
            <button
              type="button"
              onClick={() => setBulkRemoveOpen(true)}
              title={
                activeViewId
                  ? 'Remove the selected accounts from this view'
                  : 'Remove the selected accounts'
              }
              className="mx-1 flex h-7 items-center gap-1.5 rounded-md px-3 text-sm font-medium whitespace-nowrap text-red-600 outline-hidden hover:bg-red-50 hover:text-red-700 focus-visible:ring-2 focus-visible:ring-red-500"
            >
              <Trash2 size={14} aria-hidden="true" />
              {activeViewId ? 'Remove from view' : 'Remove accounts'}
            </button>
            <span
              aria-hidden="true"
              className="h-5 w-px shrink-0 bg-gray-200"
            />
            <button
              type="button"
              onClick={() => setRowSelection(new Set())}
              aria-label="Clear selection"
              title="Clear selection"
              className="ml-1 flex h-7 w-7 items-center justify-center rounded-md text-gray-500 outline-hidden hover:bg-gray-100 hover:text-gray-900 focus-visible:ring-2 focus-visible:ring-brand-500"
            >
              <X size={16} aria-hidden="true" />
            </button>
          </div>
        )}
      </div>

      {/* Progress of on-demand refreshes and of backfills started by adding
          accounts — one banner per batch of generation jobs. */}
      {generation.groups.map((group) => (
        <SignalGenerationGroupBanner
          key={group.groupId}
          group={group}
          onDismiss={signalGenerationTracker.dismissGroup}
        />
      ))}

      <div className="relative -mx-4 overflow-hidden border-y border-gray-200 bg-white">
        {loading && !signals ? (
          // First load: blank space under the page's loader.
          <div aria-hidden="true" className="min-h-[188px]" />
        ) : error ? (
          <p
            role="alert"
            className="px-6 py-12 text-center text-sm text-red-700"
          >
            Couldn&apos;t load accounts. {error}
          </p>
        ) : rows.length === 0 && loading ? (
          // Loading into an empty table: blank space under the page's
          // loader, never "No accounts found" showing through it.
          <div aria-hidden="true" className="min-h-[188px]" />
        ) : rows.length === 0 ? (
          <div className="flex flex-col items-center gap-3 px-6 py-14 text-center">
            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-gray-100 text-gray-500">
              <Building2 size={20} aria-hidden="true" />
            </span>
            <p className="text-sm font-medium text-gray-900">
              No accounts found
            </p>
          </div>
        ) : (
          <div ref={tableBoxRef} className="overflow-x-auto">
            <table
              className="w-full table-fixed text-left"
              style={{ minWidth: `${tableWidths.tableMin}px` }}
            >
              <thead>
                <tr className="border-b border-gray-100 bg-gray-50 text-sm font-semibold text-gray-700">
                  <th
                    style={{
                      width: CHECKBOX_COL_WIDTH,
                      minWidth: CHECKBOX_COL_WIDTH,
                      maxWidth: CHECKBOX_COL_WIDTH,
                      left: 0,
                    }}
                    className="sticky z-20 bg-gray-50 px-0 py-2 text-center shadow-[inset_-1px_0_0_0_rgb(var(--color-gray-100))]"
                  >
                    <input
                      type="checkbox"
                      checked={allRowsSelected}
                      onChange={toggleAllRows}
                      aria-label="Select all accounts on this page"
                      className="h-4 w-4 rounded border-gray-300 text-brand-600 focus:ring-brand-500"
                    />
                  </th>
                  <th
                    style={{
                      width: tableWidths.account,
                      minWidth: ACCOUNT_COL_MIN_WIDTH,
                      left: CHECKBOX_COL_WIDTH,
                    }}
                    className="sticky z-20 bg-gray-50 px-3 py-2 shadow-[inset_-1px_0_0_0_rgb(var(--color-gray-100))]"
                  >
                    <span className="flex items-center justify-between gap-1.5">
                      Account ({total})
                      <SourceLegend />
                    </span>
                  </th>
                  {columns.map((type, i) => {
                    const subscription = subscriptionByTitle.get(type);
                    const personal = personalByTitle.get(type);
                    const standardOption = personal
                      ? undefined
                      : standardOptionByTitle.get(type);
                    const label = signalTypeLabel(type);
                    const generating = generatingByTitle.get(type);
                    // Every column: View instructions. Personal: + Edit, Hide,
                    // Delete. Standard: + Hide. A hidden column is shown again
                    // from the Columns panel (saved per view on the server).
                    const viewPromptAction = {
                      label: 'View prompt',
                      icon: FileText,
                      onSelect: () =>
                        setViewingPrompt({
                          title: label,
                          prompt:
                            personal?.signal_prompt.trim() ||
                            promptByTitle.get(type) ||
                            '',
                          personal: personal ?? null,
                        }),
                    };
                    const typeActions = personal
                      ? [
                          {
                            label: 'Edit',
                            icon: Pencil,
                            onSelect: () =>
                              setSignalsPanel({
                                open: true,
                                editing: personal,
                              }),
                          },
                          ...(typeof personal.signal_group_id === 'number'
                            ? [
                                {
                                  label: 'Hide column',
                                  icon: EyeOff,
                                  disabled: viewColumns.pending.has(
                                    columnKey(
                                      'personal',
                                      personal.signal_group_id
                                    )
                                  ),
                                  onSelect: () =>
                                    void viewColumns.toggle(
                                      personal.signal_group_id as number,
                                      'personal',
                                      false
                                    ),
                                },
                              ]
                            : []),
                          {
                            label: 'Delete',
                            icon: Trash2,
                            danger: true,
                            onSelect: () => setDeletingPersonal(personal),
                          },
                        ]
                      : standardOption
                        ? [
                            {
                              label: 'Hide column',
                              icon: EyeOff,
                              disabled: viewColumns.pending.has(
                                columnKey('standard', standardOption.id)
                              ),
                              onSelect: () =>
                                void viewColumns.toggle(
                                  standardOption.id,
                                  'standard',
                                  false
                                ),
                            },
                          ]
                        : [];
                    const moveActions = [
                      {
                        label: 'Move left',
                        icon: ArrowLeft,
                        disabled: i === 0,
                        onSelect: () =>
                          reorderColumn(type, columns[i - 1], 'before'),
                      },
                      {
                        label: 'Move right',
                        icon: ArrowRight,
                        disabled: i === columns.length - 1,
                        onSelect: () =>
                          reorderColumn(type, columns[i + 1], 'after'),
                      },
                    ];
                    const refreshColumnTarget =
                      personal && typeof personal.signal_group_id === 'number'
                        ? {
                            kind: 'personal' as const,
                            id: personal.signal_group_id,
                          }
                        : standardOption
                          ? { kind: 'standard' as const, id: standardOption.id }
                          : null;
                    const columnRefreshing = isColumnRefreshing(type);
                    const refreshColumnAction = refreshColumnTarget
                      ? [
                          {
                            label: columnRefreshing
                              ? 'Refreshing column…'
                              : 'Refresh column',
                            icon: columnRefreshing ? Loader2 : RefreshCw,
                            disabled: columnRefreshing,
                            onSelect: () =>
                              setColumnRefreshTarget({
                                ...refreshColumnTarget,
                                title: label,
                                columnKey: type,
                              }),
                          },
                        ]
                      : [];
                    const menuActions = [
                      viewPromptAction,
                      ...refreshColumnAction,
                      ...moveActions,
                      ...typeActions,
                    ];
                    const canDrag = columns.length > 1;
                    const dropHere =
                      dropTarget?.title === type && dragging !== type
                        ? dropTarget.place
                        : null;
                    return (
                      <th
                        key={type}
                        draggable={canDrag}
                        onDragStart={(e) => {
                          setDragging(type);
                          e.dataTransfer.effectAllowed = 'move';
                          // Firefox needs data set for the drag to start.
                          e.dataTransfer.setData('text/plain', type);
                        }}
                        onDragOver={(e) => {
                          if (!dragging || dragging === type) return;
                          e.preventDefault();
                          e.dataTransfer.dropEffect = 'move';
                          const rect = e.currentTarget.getBoundingClientRect();
                          const place =
                            e.clientX < rect.left + rect.width / 2
                              ? 'before'
                              : 'after';
                          if (
                            dropTarget?.title !== type ||
                            dropTarget.place !== place
                          ) {
                            setDropTarget({ title: type, place });
                          }
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          if (dragging && dropTarget?.title === type) {
                            reorderColumn(dragging, type, dropTarget.place);
                          }
                          endDrag();
                        }}
                        onDragEnd={endDrag}
                        className={`group/col relative select-none px-3 py-2 ${
                          i === 0 ? '' : 'border-l border-gray-100'
                        } ${dragging === type ? 'opacity-40' : ''} ${
                          canDrag ? 'cursor-grab active:cursor-grabbing' : ''
                        }`}
                      >
                        {/* Drop position indicator */}
                        {dropHere && (
                          <span
                            aria-hidden="true"
                            className={`pointer-events-none absolute inset-y-0 z-10 w-0.5 bg-brand-500 ${
                              dropHere === 'before' ? '-left-px' : '-right-px'
                            }`}
                          />
                        )}
                        <span className="flex items-center justify-between gap-2">
                          <span className="flex min-w-0 items-center gap-1.5">
                            {canDrag && (
                              <span
                                title="Drag to reorder"
                                className="-ml-2 flex shrink-0 text-gray-300 opacity-0 transition-opacity group-hover/col:opacity-100"
                              >
                                <GripVertical size={14} aria-hidden="true" />
                              </span>
                            )}
                            {/* Type icon: one person = personal, group = standard. */}
                            {personal ? (
                              <span
                                title="Personal column — only you can see it"
                                className="flex shrink-0 text-gray-400"
                              >
                                <UserRound
                                  size={14}
                                  aria-label="Personal column"
                                />
                              </span>
                            ) : (
                              <span
                                title="Standard column — shared with every user"
                                className="flex shrink-0 text-gray-400"
                              >
                                <Users size={14} aria-label="Standard column" />
                              </span>
                            )}
                            <span className="min-w-0 truncate" title={label}>
                              {label}
                            </span>
                            {generating && (
                              <SignalGenerationBadge job={generating} />
                            )}
                          </span>
                          <span className="flex shrink-0 items-center gap-1">
                            {subscription && (
                              <SignalSubscriptionBell
                                label={label}
                                item={subscription}
                                onToggle={(key, next) =>
                                  void subscriptions.toggle(key, next)
                                }
                              />
                            )}
                            <ColumnHeaderMenu
                              label={label}
                              actions={menuActions}
                            />
                          </span>
                        </span>
                      </th>
                    );
                  })}
                  {columns.length === 0 && (
                    // No signal columns in this view: one quiet line and a
                    // link to the Columns panel, instead of a blank stretch.
                    <th className="border-l border-gray-100 px-4 py-2 text-xs font-normal text-gray-400">
                      No signal columns ·{' '}
                      <button
                        type="button"
                        onClick={() =>
                          setSignalsPanel({ open: true, editing: null })
                        }
                        className="rounded font-medium text-brand-600 outline-hidden hover:underline focus-visible:ring-2 focus-visible:ring-brand-500"
                      >
                        Add columns
                      </button>
                    </th>
                  )}
                </tr>
              </thead>
              <tbody className="rise-in-stagger divide-y divide-gray-100">
                {rows.map((row, rowIndex) => {
                  const rowChecked = rowSelection.has(row.accountId);
                  const sourceDot = row.source
                    ? SOURCE_DOT[row.source]
                    : undefined;
                  return (
                    // bg-white on the row so the sticky first cell has an
                    // opaque, hover-reactive background (bg-inherit).
                    <tr
                      key={row.accountId}
                      className="group bg-white hover:bg-gray-50"
                    >
                      <td
                        style={{
                          width: CHECKBOX_COL_WIDTH,
                          minWidth: CHECKBOX_COL_WIDTH,
                          maxWidth: CHECKBOX_COL_WIDTH,
                          left: 0,
                        }}
                        className="sticky z-10 bg-inherit px-0 py-2 text-center align-middle shadow-[inset_-1px_0_0_0_rgb(var(--color-gray-100))]"
                      >
                        <label className="flex h-5 w-full cursor-pointer items-center justify-center">
                          <input
                            type="checkbox"
                            checked={rowChecked}
                            onChange={() => toggleRow(row.accountId)}
                            aria-label={`Select ${row.name}`}
                            className={`h-4 w-4 rounded border-gray-300 text-brand-600 focus:ring-brand-500 ${
                              rowChecked ? '' : 'hidden group-hover:block'
                            }`}
                          />
                          <span
                            className={`text-xs text-gray-400 ${
                              rowChecked ? 'hidden' : 'group-hover:hidden'
                            }`}
                          >
                            {(page - 1) * PAGE_SIZE + rowIndex + 1}
                          </span>
                        </label>
                      </td>
                      <td
                        style={{
                          width: tableWidths.account,
                          minWidth: ACCOUNT_COL_MIN_WIDTH,
                          left: CHECKBOX_COL_WIDTH,
                        }}
                        className="sticky z-10 bg-inherit px-3 py-2 align-middle shadow-[inset_-1px_0_0_0_rgb(var(--color-gray-100))]"
                      >
                        <button
                          type="button"
                          onClick={() =>
                            navigate(
                              `/accounts/${encodeURIComponent(row.accountId)}`
                            )
                          }
                          // Hover shows the full name (the cell cuts it to one line).
                          title={row.name}
                          // Dev label: exposes the id in DevTools/screen readers
                          // without rendering it on screen.
                          aria-label={`${row.name} (${row.accountId})`}
                          className="flex w-full items-center gap-2 text-left outline-hidden hover:underline focus-visible:ring-2 focus-visible:ring-brand-500"
                        >
                          {sourceDot && (
                            <span
                              title={sourceDot.label}
                              aria-hidden="true"
                              className={`h-1 w-1 shrink-0 rounded-full ${sourceDot.color}`}
                            />
                          )}
                          <AccountLogo
                            accountId={row.accountId}
                            name={row.name}
                            hasLogo={row.hasLogo}
                            size={20}
                          />
                          <span className="min-w-0 flex-1 truncate text-sm font-semibold text-brand-600 underline">
                            {row.name}
                          </span>
                        </button>
                      </td>
                      {columns.map((type, i) => {
                        // i === 0 borders the frozen Account cell — seam comes
                        // from its 1px inset shadow, so no border here (else 2px).
                        const divider =
                          i === 0 ? '' : 'border-l border-gray-100 ';
                        const cell =
                          byAccount.get(row.accountId)?.get(type) ?? [];
                        const [latest] = cell;
                        const preview = latest ? signalText(latest) : '';
                        const cellRefreshing = isCellRefreshing(
                          row.accountId,
                          type
                        );
                        if (!latest || !preview) {
                          return (
                            <td
                              key={type}
                              className={`${divider}px-3 py-2 align-middle`}
                            >
                              <div className="group/cell relative flex w-full min-w-0 items-center">
                                {cellRefreshing ||
                                generatingByTitle.has(type) ? (
                                  <span className="inline-flex items-center gap-1.5 text-xs text-brand-600">
                                    <Loader2
                                      size={12}
                                      className="animate-spin"
                                      aria-hidden="true"
                                    />
                                    {cellRefreshing
                                      ? 'Refreshing…'
                                      : 'Generating…'}
                                  </span>
                                ) : (
                                  <span className="text-xs text-gray-400">
                                    No data found
                                  </span>
                                )}
                                {!cellRefreshing && (
                                  <button
                                    type="button"
                                    aria-label={`Refresh ${signalTypeLabel(type)} for ${row.name}`}
                                    onClick={() =>
                                      refreshCell(row.accountId, type, row.name)
                                    }
                                    className="absolute right-0 top-1/2 -translate-y-1/2 rounded-md border border-gray-200 bg-white p-1 text-gray-500 opacity-0 shadow-xs transition-opacity hover:text-gray-900 focus-visible:opacity-100 group-focus-within/cell:opacity-100 group-hover/cell:opacity-100"
                                  >
                                    <RefreshCw size={14} aria-hidden="true" />
                                  </button>
                                )}
                              </div>
                            </td>
                          );
                        }
                        return (
                          <SignalCell
                            key={type}
                            type={type}
                            preview={preview}
                            divider={divider}
                            refreshing={cellRefreshing}
                            onRefresh={() =>
                              refreshCell(row.accountId, type, row.name)
                            }
                            onExpand={(anchorEl, anchor) => {
                              setSignalDialog({
                                accountId: row.accountId,
                                name: row.name,
                                type,
                                items: cell,
                                anchorEl,
                                anchor,
                              });
                            }}
                          />
                        );
                      })}
                      {columns.length === 0 && (
                        <td
                          aria-hidden="true"
                          className="border-l border-gray-100"
                        />
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {!loading && !error && total > 0 && (
          <Pagination
            page={page}
            totalPages={pageCount}
            total={total}
            rangeStart={start}
            rangeEnd={end}
            noun="accounts"
            busy={loading}
            onPageChange={(p) => setPage(Math.min(pageCount, Math.max(1, p)))}
          />
        )}
      </div>

      {signalDialog && (
        <SignalListPopover
          key={`${signalDialog.accountId}::${signalDialog.type}`}
          accountId={signalDialog.accountId}
          accountName={signalDialog.name}
          signalType={signalDialog.type}
          items={signalDialog.items}
          anchorEl={signalDialog.anchorEl ?? null}
          anchor={signalDialog.anchor}
          onClose={() => setSignalDialog(null)}
          onRefresh={() =>
            refreshCell(
              signalDialog.accountId,
              signalDialog.type,
              signalDialog.name
            )
          }
          refreshing={isCellRefreshing(
            signalDialog.accountId,
            signalDialog.type
          )}
        />
      )}

      <ColumnsManager
        open={signalsPanel.open}
        onClose={() => setSignalsPanel((s) => ({ ...s, open: false }))}
        viewId={activeViewId}
        editing={signalsPanel.editing}
        onSaved={async () => {
          const signalsReloaded = refetchSignals();
          // The table's column set comes from this scope's cached column
          // config — reload it so a new (or renamed) column shows at once.
          const columnsReloaded = viewColumns.reload();
          // Other cached pages/views hold the old column set: mark them
          // stale (no request now) so revisiting one reloads it.
          void queryClient.invalidateQueries({
            queryKey: ['accountsPage'],
            refetchType: 'none',
          });
          // A newly created column gets its notification subscription
          // server-side — reload so its bell shows without a page refresh.
          subscriptions.reload();
          // The form keeps its loader up until both land.
          await Promise.all([signalsReloaded, columnsReloaded]);
        }}
        columns={viewColumns}
        personalByTitle={personalByTitle}
        orderedVisibleTitles={columns}
        reorderColumn={reorderColumn}
        onEditPersonal={(signal) =>
          setSignalsPanel({ open: true, editing: signal })
        }
        onDeletePersonal={(signal) => setDeletingPersonal(signal)}
      />

      <Sheet
        open={viewingPrompt !== null}
        onClose={() => setViewingPrompt(null)}
        title={viewingPrompt?.title ?? ''}
        description={
          viewingPrompt?.personal
            ? 'Personal column — only you can see it.'
            : 'Standard column — shared with every user.'
        }
        footer={
          viewingPrompt?.personal ? (
            <button
              type="button"
              onClick={() => {
                const personal = viewingPrompt.personal;
                setViewingPrompt(null);
                setSignalsPanel({ open: true, editing: personal });
              }}
              className="flex items-center gap-2 rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700"
            >
              <Pencil size={14} aria-hidden="true" />
              Edit
            </button>
          ) : undefined
        }
      >
        <div className="flex flex-col gap-1.5">
          <p className="text-sm font-medium text-gray-700">Instructions</p>
          {viewingPrompt?.prompt ? (
            <p className="rounded-lg border border-gray-200 bg-gray-50 p-3 text-sm leading-relaxed whitespace-pre-wrap break-words text-gray-800">
              {viewingPrompt.prompt}
            </p>
          ) : (
            <p className="text-sm text-gray-500">
              No instructions available for this column.
            </p>
          )}
        </div>
      </Sheet>

      <ConfirmDialog
        open={deletingPersonal !== null}
        busy={deletingBusy}
        title={`Delete “${
          deletingPersonal ? signalTypeLabel(deletingPersonal.signal_title) : ''
        }”?`}
        confirmLabel="Delete column"
        onCancel={() => {
          if (!deletingBusy) setDeletingPersonal(null);
        }}
        onConfirm={() => {
          if (deletingPersonal) void deletePersonal(deletingPersonal);
        }}
      >
        <p>
          This removes your personal column and its results from your Accounts
          table. This can&apos;t be undone.
        </p>
      </ConfirmDialog>

      <AddAccountsDialog
        open={addAccountsFlow === 'philips'}
        onClose={() => setAddAccountsFlow(null)}
        onAdded={reloadAccounts}
      />
      <CustomAccountsDialog
        open={addAccountsFlow === 'custom'}
        onClose={() => setAddAccountsFlow(null)}
        onAdded={reloadAccounts}
      />
      <ManageViewAccountsDialog
        open={managingViewAccounts}
        viewId={activeViewId}
        viewName={activeView?.name ?? ''}
        onClose={() => setManagingViewAccounts(false)}
        onAdded={() => {
          reloadAccounts();
          accountViews.reload();
        }}
      />
      <CreateViewDialog
        open={creatingView}
        sourceViewId={activeViewId}
        onClose={() => setCreatingView(false)}
        onCreated={(viewId) => {
          accountViews.reload();
          selectView(viewId);
        }}
      />
      <RenameViewDialog
        open={renamingView !== null}
        initialName={renamingView?.name ?? ''}
        busy={renameViewBusy}
        onCancel={() => {
          if (!renameViewBusy) setRenamingView(null);
        }}
        onSubmit={(name) => void submitRenameView(name)}
      />
      <ConfirmDialog
        open={deletingView !== null}
        busy={deleteViewBusy}
        title={`Delete “${deletingView?.name ?? ''}”?`}
        confirmLabel="Delete view"
        onCancel={() => {
          if (!deleteViewBusy) setDeletingView(null);
        }}
        onConfirm={() => void confirmDeleteView()}
      >
        <p>
          This only deletes the view itself — the accounts in it, and your
          access to them everywhere else, are unchanged. This can&apos;t be
          undone.
        </p>
      </ConfirmDialog>

      <ConfirmDialog
        open={bulkRemoveOpen}
        busy={bulkRemoving}
        title={`Remove ${rowSelection.size} account${
          rowSelection.size === 1 ? '' : 's'
        } from ${activeViewId ? (activeView?.name ?? 'this view') : 'your view'}?`}
        confirmLabel="Remove"
        onCancel={() => {
          if (!bulkRemoving) setBulkRemoveOpen(false);
        }}
        onConfirm={() => void confirmBulkRemove()}
      >
        <p>
          {activeViewId ? (
            <>
              This only removes {rowSelection.size === 1 ? 'it' : 'them'} from
              this view — the account{rowSelection.size === 1 ? '' : 's'}{' '}
              themselves, every other view, and your main Accounts page are
              unchanged. You can add {rowSelection.size === 1 ? 'it' : 'them'}{' '}
              back any time from &quot;Add accounts&quot;.
            </>
          ) : (
            <>
              This removes {rowSelection.size === 1 ? 'it' : 'them'} from your
              own Accounts page and every saved view — the account
              {rowSelection.size === 1 ? '' : 's'} themselves, and anyone
              else&apos;s access, is unchanged. You can add{' '}
              {rowSelection.size === 1 ? 'it' : 'them'} back any time from
              &quot;Add accounts&quot;.
            </>
          )}
        </p>
      </ConfirmDialog>

      <ConfirmDialog
        open={columnRefreshTarget !== null}
        busy={columnRefreshBusy}
        busyLabel="Refreshing…"
        title={`Refresh “${columnRefreshTarget?.title ?? ''}”?`}
        confirmLabel="Refresh column"
        onCancel={() => {
          if (!columnRefreshBusy) setColumnRefreshTarget(null);
        }}
        onConfirm={() => void confirmColumnRefresh()}
      >
        <p>
          This regenerates “{columnRefreshTarget?.title}” for all {total}{' '}
          account{total === 1 ? '' : 's'} in{' '}
          {activeViewId ? (activeView?.name ?? 'this view') : 'All accounts'},
          spending tokens for every one of them. Other columns are unaffected.
        </p>
      </ConfirmDialog>

      <Toaster />
    </div>
  );
}

// Small "what do the colored dots mean" popover for the Account column
// header — portalled to <body> (same pattern as ColumnHeaderMenu) since the
// table scroller clips overflow, so a plain absolutely-positioned popover
// would otherwise get cut off.
function SourceLegend() {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState({ top: 0, left: 0 });
  const buttonRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (!open || !buttonRef.current) return;
    const r = buttonRef.current.getBoundingClientRect();
    setPos({ top: r.bottom + 4, left: r.left });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (
        !popoverRef.current?.contains(target) &&
        !buttonRef.current?.contains(target)
      ) {
        close();
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('scroll', close, { capture: true });
    window.addEventListener('resize', close);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('scroll', close, { capture: true });
      window.removeEventListener('resize', close);
    };
  }, [open]);

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label="What the account source colors mean"
        aria-haspopup="dialog"
        aria-expanded={open}
        className={`shrink-0 rounded-md p-1 font-normal normal-case outline-hidden hover:bg-gray-100 focus-visible:ring-2 focus-visible:ring-brand-500 ${
          open ? 'bg-gray-100' : ''
        }`}
      >
        <span
          className="relative flex h-1 w-2.5 items-center"
          aria-hidden="true"
        >
          {Object.values(SOURCE_DOT).map(({ color }, i) => (
            <span
              key={color}
              className={`absolute h-1 w-1 rounded-full ring-1 ring-gray-50 ${color}`}
              style={{ left: i * 3 }}
            />
          ))}
        </span>
      </button>
      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={popoverRef}
            role="dialog"
            aria-label="What the account source colors mean"
            style={{
              position: 'fixed',
              top: pos.top,
              left: pos.left,
              zIndex: 95,
            }}
            className="animate-popover-in w-56 rounded-lg border border-gray-200 bg-white p-3 shadow-lg"
          >
            <p className="mb-2 text-xs font-semibold text-gray-700">
              Account source
            </p>
            <ul className="flex flex-col gap-1.5">
              {Object.entries(SOURCE_DOT).map(([key, { color, label }]) => (
                <li
                  key={key}
                  className="flex items-center gap-2 text-xs text-gray-600"
                >
                  <span
                    className={`h-2 w-2 shrink-0 rounded-full ${color}`}
                    aria-hidden="true"
                  />
                  {label}
                </li>
              ))}
            </ul>
          </div>,
          document.body
        )}
    </>
  );
}

// Every cell with content can be expanded (short ones too), for the full
// text with its citations and the Deep dive action.
function SignalCell({
  type,
  preview,
  divider,
  onExpand,
  onRefresh,
  refreshing,
}: {
  type: string;
  preview: string;
  divider: string;
  onExpand: (
    anchorEl: HTMLElement,
    anchor: { top: number; bottom: number; left: number; right: number }
  ) => void;
  onRefresh?: () => void;
  refreshing?: boolean;
}) {
  // While refreshing, Expand and Refresh are gone (no second run, no
  // stale output opened) until the new output has been loaded.
  if (refreshing) {
    return (
      <td className={`${divider}px-3 py-2 align-middle`} aria-busy="true">
        <div className="flex w-full min-w-0 items-center gap-2">
          <p
            className="min-w-0 flex-1 truncate text-xs text-gray-400"
            title={preview}
          >
            {preview}
          </p>
          <span
            role="status"
            className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-brand-600"
          >
            <Loader2 size={12} className="animate-spin" aria-hidden="true" />
            Refreshing…
          </span>
        </div>
      </td>
    );
  }
  return (
    <td className={`${divider}px-3 py-2 align-middle`}>
      <div className="group/cell relative flex w-full min-w-0 flex-col">
        {onRefresh && (
          <button
            type="button"
            aria-label={`Refresh ${signalTypeLabel(type)} signal`}
            onClick={onRefresh}
            className="absolute right-7 top-1/2 -translate-y-1/2 rounded-md border border-gray-200 bg-white p-1 text-gray-500 opacity-0 shadow-xs transition-opacity hover:text-gray-900 focus-visible:opacity-100 group-focus-within/cell:opacity-100 group-hover/cell:opacity-100"
          >
            <RefreshCw size={14} aria-hidden="true" />
          </button>
        )}
        <p className="truncate text-xs text-gray-800" title={preview}>
          {preview}
        </p>
        <button
          type="button"
          aria-label={`Expand ${signalTypeLabel(type)} signal`}
          onClick={(e) => {
            const td = e.currentTarget.closest('td') ?? e.currentTarget;
            const r = td.getBoundingClientRect();
            onExpand(td, {
              top: r.top,
              bottom: r.bottom,
              left: r.left,
              right: r.right,
            });
          }}
          className="absolute right-0 top-1/2 -translate-y-1/2 rounded-md border border-gray-200 bg-white p-1 text-gray-500 opacity-0 shadow-xs transition-opacity hover:text-gray-900 focus-visible:opacity-100 group-focus-within/cell:opacity-100 group-hover/cell:opacity-100"
        >
          <Expand size={14} />
        </button>
      </div>
    </td>
  );
}

function SignalListPopover({
  accountId,
  accountName,
  signalType,
  items,
  anchorEl,
  anchor,
  onClose,
  onRefresh,
  refreshing,
}: {
  accountId: string;
  accountName: string;
  signalType: string;
  items: AccountSignal[];
  anchorEl: HTMLElement | null;
  anchor: { top: number; bottom: number; left: number; right: number };
  onClose: () => void;
  onRefresh?: () => void;
  refreshing?: boolean;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [pos, setPos] = useState(() => computePos(anchor));
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const requestClose = () => {
    if (leaving) return;
    setLeaving(true);
    setTimeout(() => onCloseRef.current(), 150);
  };
  const closeRef = useRef(requestClose);
  closeRef.current = requestClose;

  // Same Deep dive as a Home insight. The backend builds the question from
  // the cell's newest result (the one the cell shows), by its id; a
  // negative id is a standard signal, which the backend resolves itself.
  const deepDive = useDeepDive(onClose);
  const startDeepDive = () =>
    deepDive.start(async () => {
      const [latest] = items;
      if (!latest) throw new Error('This cell has no result to deep-dive.');
      const query = await fetchSignalDeepDiveQuery({
        signal_id: latest.id,
        account_id: accountId,
      });
      return { accountId, query };
    });

  useEffect(() => {
    const id = requestAnimationFrame(() => setVisible(true));
    return () => cancelAnimationFrame(id);
  }, []);

  // Keep the popover glued to the invoking cell during any scroll/resize.
  useEffect(() => {
    const update = () => {
      const r = anchorEl?.getBoundingClientRect() ?? anchor;
      // Anchor scrolled out of view (under the topbar / off-screen):
      // dismiss instead of leaving a orphaned floating panel.
      if (
        r.bottom < MIN_TOP ||
        r.top > window.innerHeight - 8 ||
        r.right < 0 ||
        r.left > window.innerWidth
      ) {
        closeRef.current();
        return;
      }
      setPos(
        computePos({
          top: r.top,
          bottom: r.bottom,
          left: r.left,
          right: r.right,
        })
      );
    };
    update();
    document.addEventListener('scroll', update, { capture: true });
    window.addEventListener('resize', update);
    return () => {
      document.removeEventListener('scroll', update, { capture: true });
      window.removeEventListener('resize', update);
    };
  }, [anchorEl, anchor]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') requestClose();
    };
    const onPointerDown = (e: PointerEvent) => {
      // A citation's tooltip is portalled outside the panel; clicking its
      // link isn't an outside click.
      if (
        !panelRef.current?.contains(e.target as Node) &&
        !isInCitationTooltip(e.target)
      )
        requestClose();
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointerDown);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [leaving]);

  if (typeof document === 'undefined') return null;

  const shown = visible && !leaving;

  return createPortal(
    <div
      ref={panelRef}
      role="dialog"
      aria-label={`${signalTypeLabel(signalType)} signals for ${accountName}`}
      style={{
        position: 'fixed',
        left: pos.left,
        top: pos.styleTop,
        width: pos.width,
        maxHeight: pos.maxHeight,
        zIndex: 90,
        opacity: shown ? 1 : 0,
        transform: shown
          ? 'translateY(0) scale(1)'
          : 'translateY(4px) scale(0.98)',
        transition: 'opacity 150ms ease, transform 150ms ease',
      }}
      className="flex flex-col overflow-hidden rounded-lg border border-gray-200 bg-white shadow-xl"
    >
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-gray-100 px-3 py-2">
        <div className="min-w-0">
          <h2 className="truncate text-xs font-semibold text-gray-900">
            {signalTypeLabel(signalType)}
          </h2>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <DeepDiveButton
            size="sm"
            busy={deepDive.busy}
            onClick={() => void startDeepDive()}
          />
          {onRefresh && (
            <button
              type="button"
              onClick={onRefresh}
              disabled={refreshing}
              aria-label={`Refresh ${signalTypeLabel(signalType)} signal`}
              className="shrink-0 rounded-md p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-600 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {refreshing ? (
                <Loader2
                  size={14}
                  className="animate-spin"
                  aria-hidden="true"
                />
              ) : (
                <RefreshCw size={14} />
              )}
            </button>
          )}
          <button
            type="button"
            onClick={requestClose}
            aria-label="Close signals panel"
            className="shrink-0 rounded-md p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-600"
          >
            <X size={14} />
          </button>
        </div>
      </div>
      {deepDive.error && (
        <p
          role="alert"
          className="mx-2.5 mt-2 shrink-0 rounded-md border border-red-200 bg-red-50 px-2 py-1.5 text-xs text-red-700"
        >
          {deepDive.error}
        </p>
      )}
      <ul className="min-h-0 flex-1 space-y-2 overflow-x-hidden overflow-y-auto p-2.5">
        {items.map((item) => (
          <li
            key={item.id}
            className="min-w-0 overflow-hidden rounded-lg border border-gray-200 bg-white"
          >
            <SignalItemContent item={item} />
          </li>
        ))}
      </ul>
    </div>,
    document.body
  );
}

// Topbar is h-14 (56px). The popover must never slide under it (it renders
// at z-90, below the topbar's z-100) and must clear the vertical scrollbar.
const TOPBAR_H = 56;
const MIN_TOP = TOPBAR_H + 8;

function computePos(anchor: {
  top: number;
  bottom: number;
  left: number;
  right: number;
}): {
  width: number;
  left: number;
  maxHeight: number;
  styleTop: number;
} {
  const width = 280;
  // clientWidth excludes the vertical scrollbar, so the panel can never
  // overlap it; innerWidth would let it slide underneath the scrollbar.
  const viewportW =
    (typeof document !== 'undefined'
      ? document.documentElement.clientWidth
      : window.innerWidth) || window.innerWidth;
  // Left edge lines up with the invoking cell (clamped to stay on screen).
  const left = Math.max(8, Math.min(anchor.left, viewportW - width - 8));
  // Always directly below the cell — never flips above it. Snapped under
  // topbar range it just clears MIN_TOP (anchor is dismissed once it scrolls
  // that far up).
  const styleTop = Math.max(anchor.bottom + 8, MIN_TOP);
  // Shrink to the space actually available below the cell. The 120px floor
  // keeps the panel usable on bottom rows; if the viewport had even less,
  // the scroll listener re-anchors it as soon as the user scrolls.
  const maxHeight = Math.max(
    120,
    Math.min(window.innerHeight * 0.55, window.innerHeight - styleTop - 8)
  );
  return { width, left, maxHeight, styleTop };
}

/**
 * Checks whether a signal represents an actual change or finding.
 * If text indicates "no change found", "no confirmed changes", etc., returns false
 * so that unnecessary expand buttons/popovers are hidden.
 */
export function hasSignalChange(
  text: string | null | undefined,
  items?: AccountSignal[]
): boolean {
  if (items && items.length > 0) {
    return items.some((it) => hasSignalChange(signalText(it)));
  }

  if (!text || typeof text !== 'string') return false;
  const clean = text.trim();
  if (!clean) return false;

  const lower = clean.toLowerCase();

  // Explicit positive prefix
  if (/^yes\b/i.test(clean)) return true;

  // Explicit negative prefixes for changes/signals
  if (
    /^no\s+(?:confirmed|relevant|significant|recent|leadership|c-suite|executive|new|active)?\s*changes?/i.test(
      clean
    )
  ) {
    return false;
  }

  if (
    /^no\s+(?:new|active|recent|relevant|confirmed|significant)\b/i.test(clean)
  ) {
    return false;
  }

  if (
    /^(?:none|no\s+data|no\s+information|no\s+records?|no\s+findings?)\s+(?:found|identified|reported|captured|available)?/i.test(
      clean
    )
  ) {
    return false;
  }

  // "No. Facts: ..." or "No, facts: ..." or "No. ..."
  if (/^no\b[.,;:—\-\s]/i.test(clean)) {
    if (
      /^no\b[.,;:—\-\s]+(?:facts?:?\s*)?(?:no\b|none\b|not\b|neither\b|there\s+(?:are|is)\s+no\b)/i.test(
        clean
      ) ||
      /none\s+identified|no\s+active|no\s+confirmed|no\s+changes|no\s+relevant|not\s+identified|not\s+found|no\s+evidence|none\s+found/i.test(
        lower
      )
    ) {
      return false;
    }
  }

  return true;
}

// Sources on the signal itself (sources/citations/source) plus any cited in
// its text — see utils/citations.ts.
function parseSignalItem(item: AccountSignal) {
  const anyItem = item as unknown as Record<string, unknown>;
  const { bodyText, sources } = extractCitations(
    signalText(item),
    anyItem.sources ?? anyItem.citations ?? anyItem.source
  );
  // Each badge's hover tooltip shows its source category, as on insights.
  return { bodyText, sources: labelSources(sources, item.citation_sources) };
}

function SignalItemContent({ item }: { item: AccountSignal }) {
  const { bodyText, sources } = parseSignalItem(item);

  return (
    <div className="min-w-0 px-3 py-2">
      {bodyText ? (
        <p className="text-xs leading-snug text-gray-700 break-words [overflow-wrap:anywhere]">
          <CitedText text={bodyText} sources={sources} />
        </p>
      ) : (
        <p className="text-xs text-gray-400">No description.</p>
      )}

      {/* Bottom source row hidden per user request
      {sources.length > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-1 border-t border-gray-100 pt-1.5 text-xs text-gray-500">
          <span className="font-medium text-gray-600">
            {sources.length === 1 ? 'Source:' : 'Sources:'}
          </span>
          {sources.map((src, idx) => (
            <span key={src.url || idx} className="inline-flex items-center">
              <a
                href={src.url}
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-brand-600 underline hover:text-brand-800 focus:outline-hidden focus:ring-1 focus:ring-brand-500"
                title={src.title || src.url}
              >
                {idx + 1}
              </a>
              {idx < sources.length - 1 && (
                <span className="mr-1 text-gray-400">,</span>
              )}
            </span>
          ))}
        </div>
      )}
      */}
    </div>
  );
}
