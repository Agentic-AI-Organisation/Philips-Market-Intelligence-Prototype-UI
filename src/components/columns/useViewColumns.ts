import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { accountViewSignalsApi } from '~/api/accountViewSignals';
import { ApiError } from '~/api/client';
import { personalSignalsApi } from '~/api/personalSignals';
import type { PersonalSignal } from '~/api/personalSignalsMapping';
import { signalConfigApi } from '~/api/signalConfig';
import { KNOWN_SIGNAL_TYPES, signalTypeLabel } from '~/api/signals';
import { standardColumnPreferencesApi } from '~/api/standardColumnPreferences';
import { standardPromptsByTitle } from '~/api/standardColumnPreferencesMapping';
import { toast } from '~/components/admin/toast';
import { signalGenerationTracker } from '~/components/columns/signalGenerationTracker';

export type ColumnKind = 'standard' | 'personal';

export interface ViewColumnOption {
  /** standard_column_id for a standard column, signal_group_id for a
   * personal one — unique only within its own kind, so callers key on
   * (kind, id) together (see columnKey). */
  id: number;
  kind: ColumnKind;
  title: string;
  /** In this exact scope — "All accounts" or the one active saved view. */
  visible: boolean;
  /** Standard columns carry it on every option (from the catalog or the
   * table); personal ones only while they're visible (from the table) —
   * a hidden personal signal's prompt isn't available without un-hiding it. */
  prompt?: string;
  /** This scope's persisted column_order — from the preference row while
   * visible, from the catalog/available entry while hidden. Only visible
   * entries' order is meaningful for rendering the table (see
   * useViewColumns's own `visibleColumns`). */
  order: number;
}

interface Options {
  /** null = "All accounts" — global, per-user scope. A saved view's id
   * scopes show/hide/reuse to just that view instead. */
  viewId: string | null;
  /** The rows currently in the Accounts table (GET /account-signals or its
   * view-scoped equivalent) — used only for a visible column's live prompt
   * text (fresher than the catalog's static one) and for personalByTitle
   * below; visibility and title themselves come from the bootstrap, never
   * from whether a row happens to exist here. */
  signals: ReadonlyArray<{
    id?: unknown;
    signal_title?: unknown;
    signal_prompt?: unknown;
    is_standard?: unknown;
    standard_column_id?: unknown;
    signal_group_id?: unknown;
  }>;
  /** Title -> personal column, from those same rows (see personalSignalsFromRows). */
  personalByTitle: ReadonlyMap<string, PersonalSignal>;
  /** Refetch the table's signals — needed after a column is shown (its data
   * was never loaded while hidden), and either way for a personal column
   * (no client-side filter covers it, unlike a standard column). */
  refetchSignals: () => void;
  /** Refetch the notification-subscription list — a column just shown for
   * the first time in this scope has no entry there yet (the cached list
   * predates it), so its bell would otherwise stay missing until some
   * unrelated refetch happens to land. Optional since not every caller
   * needs bells (e.g. a future headless use of this hook). */
  refetchSubscriptions?: () => void;
}

function isNoAccess(err: unknown) {
  return err instanceof ApiError && (err.status === 401 || err.status === 403);
}

export function columnKey(kind: ColumnKind, id: number): string {
  return `${kind}:${id}`;
}

interface SignalConfigData {
  standardAvailable: {
    standard_column_id: number;
    signal_title: string;
    signal_prompt: string;
    column_order: number;
  }[];
  standardVisible: {
    standard_column_id: number;
    column_order: number;
    is_visible: boolean;
    signal_title: string;
  }[];
  personalAvailable: {
    signal_group_id: number;
    signal_title: string;
    signal_prompt: string;
  }[];
  personalVisible: {
    signal_group_id: number;
    column_order: number;
    is_visible: boolean;
    signal_title: string;
  }[];
}

// Exported so main.tsx can prefetch the global ("All accounts") bootstrap
// in the background right after login.
export function signalConfigQueryKey(viewId: string | null) {
  return ['signalConfig', viewId] as const;
}

export async function fetchSignalConfig(
  viewId: string | null
): Promise<SignalConfigData> {
  const config = viewId
    ? await accountViewSignalsApi.getSignalConfig(viewId)
    : await signalConfigApi.get();
  return {
    standardAvailable: config.standard.available,
    standardVisible: config.standard.visible,
    personalAvailable: config.personal.available,
    personalVisible: config.personal.visible,
  };
}

/**
 * Full customization of both standard and personal smart columns, merged
 * into one list — in "All accounts" (viewId null) or any saved view alike.
 * Replaces useStandardColumnVisibility + usePersonalColumnInclusion: a
 * column's visibility here is scoped only to the caller's current scope,
 * never copied to or from "All accounts" or any other view.
 *
 * The bootstrap itself is cached under ['signalConfig', viewId] — switching
 * back to a view already visited this session (or landing on "All
 * accounts" right after the background prefetch in main.tsx resolves)
 * reads from cache instantly instead of refetching.
 */
const EMPTY: readonly never[] = [];

export function useViewColumns({
  viewId,
  signals,
  personalByTitle,
  refetchSignals,
  refetchSubscriptions,
}: Options) {
  const queryClient = useQueryClient();
  const queryKey = useMemo(() => signalConfigQueryKey(viewId), [viewId]);
  const query = useQuery({
    queryKey,
    queryFn: () => fetchSignalConfig(viewId),
  });

  // "Visible" here means "has a preference row" — every row carries its own
  // is_visible, which may be false (a previously-added, now-hidden column).
  // Never filtered client-side by row presence in `signals`, so a column
  // with zero signal rows loaded anywhere else still renders correctly.
  // Stable empty fallback so the memos below don't recompute every render
  // while the config is still loading.
  const standardAvailable = query.data?.standardAvailable ?? EMPTY;
  const standardVisible = query.data?.standardVisible ?? EMPTY;
  const personalAvailable = query.data?.personalAvailable ?? EMPTY;
  const personalVisible = query.data?.personalVisible ?? EMPTY;

  const isLoading = query.isPending;
  const error = query.error
    ? isNoAccess(query.error)
      ? "You don't have access to change columns."
      : query.error instanceof Error && query.error.message
        ? query.error.message
        : 'Failed to load columns'
    : null;

  // (kind:id) -> visible: the user's latest choices, applied over the fetched data.
  const [overrides, setOverrides] = useState<ReadonlyMap<string, boolean>>(
    new Map()
  );
  const [pending, setPending] = useState<ReadonlySet<string>>(new Set());
  const pendingRef = useRef(new Set<string>());
  const mountedRef = useRef(false);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // Every piece of per-scope client override state must be dropped the
  // instant the active view/scope changes — this hook's instance stays
  // mounted across view switches (Accounts.tsx relies on that for its
  // loading-skeleton transition), so without this an override set in one
  // view (e.g. "show this column") would otherwise keep silently applying
  // in every other view/scope rendered afterward, even though nothing was
  // ever written to the wrong view's own table. The bootstrap DATA itself
  // no longer needs resetting here — it lives in the query cache, keyed by
  // viewId, so React Query already serves the right scope's data (or shows
  // isPending while fetching it for the first time) on its own.
  useEffect(() => {
    setOverrides(new Map());
    pendingRef.current = new Set();
    setPending(new Set());
  }, [viewId]);

  // Invalidates every scope's signalConfig cache, not just this one
  // (['signalConfig'] partial-matches every ['signalConfig', viewId] key) —
  // a save here can change what's available elsewhere too: a brand-new
  // personal signal becomes addable in every other view and "All
  // accounts" immediately, and an edited title/prompt should read fresh
  // there too. Without this, a view visited earlier in the session keeps
  // serving its stale "available" list until its cache naturally expires.
  // Resolves once the active scope's config has refetched, so a caller
  // can keep a loader up until a just-created column is really there.
  const reload = useCallback(
    () => queryClient.invalidateQueries({ queryKey: ['signalConfig'] }),
    [queryClient]
  );

  const patchConfig = useCallback(
    (updater: (prev: SignalConfigData) => SignalConfigData) => {
      queryClient.setQueryData<SignalConfigData>(queryKey, (prev) =>
        prev ? updater(prev) : prev
      );
    },
    [queryClient, queryKey]
  );

  // A live row's prompt, when loaded, is fresher than the catalog's static
  // one — layered on top of a visible standard column's own prompt below.
  const visibleStandardPrompts = useMemo(
    () => standardPromptsByTitle(signals),
    [signals]
  );
  const standardOverrides = useMemo(() => {
    const m = new Map<number, boolean>();
    for (const [k, v] of overrides) {
      if (k.startsWith('standard:'))
        m.set(Number(k.slice('standard:'.length)), v);
    }
    return m;
  }, [overrides]);
  // Standard/personal visibility and title both come directly from the
  // bootstrap's own visible/available lists now (never from whether
  // `signals` happens to have a row for a title) — a column configured
  // visible in this scope still renders correctly even with zero signal
  // rows loaded for every account currently on the page.
  const standardOptions = useMemo<ViewColumnOption[]>(() => {
    const byId = new Map<number, ViewColumnOption>();
    for (const v of standardVisible) {
      byId.set(v.standard_column_id, {
        id: v.standard_column_id,
        kind: 'standard',
        title: v.signal_title,
        visible: standardOverrides.get(v.standard_column_id) ?? v.is_visible,
        prompt: visibleStandardPrompts.get(v.signal_title),
        order: v.column_order,
      });
    }
    for (const a of standardAvailable) {
      if (byId.has(a.standard_column_id)) continue;
      byId.set(a.standard_column_id, {
        id: a.standard_column_id,
        kind: 'standard',
        title: a.signal_title,
        visible: standardOverrides.get(a.standard_column_id) ?? false,
        prompt: a.signal_prompt.trim() || undefined,
        order: a.column_order,
      });
    }
    const rank = (title: string) => {
      const i = KNOWN_SIGNAL_TYPES.indexOf(
        title as (typeof KNOWN_SIGNAL_TYPES)[number]
      );
      return i === -1 ? KNOWN_SIGNAL_TYPES.length : i;
    };
    return [...byId.values()].sort(
      (x, y) => rank(x.title) - rank(y.title) || x.title.localeCompare(y.title)
    );
  }, [
    standardVisible,
    standardAvailable,
    standardOverrides,
    visibleStandardPrompts,
  ]);

  // signal_group_id -> the caller's own full personal-signal record, from
  // the table's currently-loaded rows — only source for a visible column's
  // live prompt text (the bootstrap itself doesn't carry one).
  const personalByGroupId = useMemo(() => {
    const m = new Map<number, PersonalSignal>();
    for (const p of personalByTitle.values()) {
      if (typeof p.signal_group_id === 'number') m.set(p.signal_group_id, p);
    }
    return m;
  }, [personalByTitle]);
  const personalOptions = useMemo<ViewColumnOption[]>(() => {
    const byId = new Map<number, ViewColumnOption>();
    for (const v of personalVisible) {
      const override = overrides.get(columnKey('personal', v.signal_group_id));
      byId.set(v.signal_group_id, {
        id: v.signal_group_id,
        kind: 'personal',
        title: v.signal_title,
        visible: override ?? v.is_visible,
        prompt: personalByGroupId.get(v.signal_group_id)?.signal_prompt,
        order: v.column_order,
      });
    }
    for (const a of personalAvailable) {
      if (byId.has(a.signal_group_id)) continue;
      const override = overrides.get(columnKey('personal', a.signal_group_id));
      byId.set(a.signal_group_id, {
        id: a.signal_group_id,
        kind: 'personal',
        title: a.signal_title,
        visible: override ?? false,
        prompt:
          typeof a.signal_prompt === 'string'
            ? a.signal_prompt.trim() || undefined
            : undefined,
        order: Number.MAX_SAFE_INTEGER,
      });
    }
    return [...byId.values()].sort((x, y) => x.title.localeCompare(y.title));
  }, [personalVisible, personalAvailable, personalByGroupId, overrides]);

  const options = useMemo<ViewColumnOption[]>(
    () => [...standardOptions, ...personalOptions],
    [standardOptions, personalOptions]
  );

  // The table's actual rendered column set — driven entirely by this
  // scope's own preferences, never by whether any currently-loaded account
  // happens to have a row for a title. A column with zero accounts having
  // data still renders (every cell just reads "No data found"); only
  // is_visible controls whether it shows at all. Dedupes a title shared by
  // a personalized standard signal — personal wins, same precedent as
  // resolveCellMeta/standardOptionByTitle lookups elsewhere.
  const visibleColumns = useMemo(() => {
    const byTitle = new Map<string, ViewColumnOption>();
    for (const o of options) {
      if (o.visible) byTitle.set(o.title, o);
    }
    return [...byTitle.values()]
      .sort((a, b) => a.order - b.order)
      .map((o) => o.title);
  }, [options]);

  const latest = useRef({
    options,
    refetchSignals,
    refetchSubscriptions,
    reload,
    viewId,
  });
  latest.current = {
    options,
    refetchSignals,
    refetchSubscriptions,
    reload,
    viewId,
  };

  const setOverride = (k: string, value: boolean | undefined) =>
    setOverrides((prev) => {
      const next = new Map(prev);
      if (value === undefined) next.delete(k);
      else next.set(k, value);
      return next;
    });

  const markPending = (k: string, on: boolean) => {
    if (on) pendingRef.current.add(k);
    else pendingRef.current.delete(k);
    if (mountedRef.current) setPending(new Set(pendingRef.current));
  };

  const toggle = useCallback(
    async (id: number, kind: ColumnKind, show: boolean) => {
      const k = columnKey(kind, id);
      if (pendingRef.current.has(k)) return;
      const option = latest.current.options.find(
        (o) => o.kind === kind && o.id === id
      );
      if (!option || option.visible === show) return;
      const label =
        kind === 'standard' ? signalTypeLabel(option.title) : option.title;

      if (!show) setOverride(k, false);
      markPending(k, true);
      const activeViewId = latest.current.viewId;
      try {
        let jobIds: string[] = [];
        // The mutation's own response already carries the authoritative
        // column_order the server just assigned/kept — patched directly
        // into the query cache below instead of a full reload() (which
        // used to re-fetch the entire bootstrap just to learn this one
        // value).
        let committedOrder: number | undefined;
        if (kind === 'standard') {
          if (activeViewId) {
            if (show) {
              const result = await accountViewSignalsApi.addStandardSignal(
                activeViewId,
                id
              );
              committedOrder = result.column_order;
            } else {
              const result =
                await accountViewSignalsApi.setStandardColumnPreference(
                  activeViewId,
                  id,
                  { is_visible: false }
                );
              committedOrder = result.column_order;
            }
          } else if (show) {
            const result = await standardColumnPreferencesApi.show(id);
            committedOrder = result.column_order;
          } else {
            const result = await standardColumnPreferencesApi.hide(id);
            committedOrder = result.column_order;
          }
        } else if (activeViewId) {
          if (show) {
            const result = await accountViewSignalsApi.addPersonalSignal(
              activeViewId,
              id
            );
            jobIds = result.job_ids;
            committedOrder = result.column_order;
          } else {
            const result =
              await accountViewSignalsApi.setPersonalColumnPreference(
                activeViewId,
                id,
                { is_visible: false }
              );
            committedOrder = result.column_order;
          }
        } else {
          const result = (await personalSignalsApi.setPreference(id, {
            is_visible: show,
          })) as { column_order?: unknown } | undefined;
          committedOrder =
            typeof result?.column_order === 'number'
              ? result.column_order
              : undefined;
        }
        if (!mountedRef.current) return;
        setOverride(k, show);
        if (typeof committedOrder === 'number') {
          const order = committedOrder;
          if (kind === 'standard') {
            patchConfig((prev) => {
              const alreadyVisible = prev.standardVisible.some(
                (v) => v.standard_column_id === id
              );
              if (alreadyVisible) {
                // A column already added before (just re-toggled) — update
                // in place. Previously this never set is_visible at all, so
                // the cache kept whatever the bootstrap last said; the
                // local `overrides` map masked that until a view switch
                // cleared it, at which point the column would silently
                // revert (or vanish, for a first-time add — see below).
                return {
                  ...prev,
                  standardVisible: prev.standardVisible.map((v) =>
                    v.standard_column_id === id
                      ? { ...v, column_order: order, is_visible: show }
                      : v
                  ),
                };
              }
              // First time this column is shown in this scope — it only
              // exists in `available` so far (no preference row until now).
              // Moving it into `visible` here (not just bumping
              // `available`'s own column_order) is what a plain reload used
              // to do implicitly; skipping it is exactly the "added column
              // vanishes after switching views and back" bug.
              const avail = prev.standardAvailable.find(
                (a) => a.standard_column_id === id
              );
              return {
                ...prev,
                standardAvailable: prev.standardAvailable.filter(
                  (a) => a.standard_column_id !== id
                ),
                standardVisible: [
                  ...prev.standardVisible,
                  {
                    standard_column_id: id,
                    signal_title: avail?.signal_title ?? option.title,
                    column_order: order,
                    is_visible: show,
                  },
                ],
              };
            });
          } else {
            patchConfig((prev) => {
              const alreadyVisible = prev.personalVisible.some(
                (v) => v.signal_group_id === id
              );
              if (alreadyVisible) {
                return {
                  ...prev,
                  personalVisible: prev.personalVisible.map((v) =>
                    v.signal_group_id === id
                      ? { ...v, column_order: order, is_visible: show }
                      : v
                  ),
                };
              }
              const avail = prev.personalAvailable.find(
                (a) => a.signal_group_id === id
              );
              return {
                ...prev,
                personalAvailable: prev.personalAvailable.filter(
                  (a) => a.signal_group_id !== id
                ),
                personalVisible: [
                  ...prev.personalVisible,
                  {
                    signal_group_id: id,
                    signal_title: avail?.signal_title ?? option.title,
                    column_order: order,
                    is_visible: show,
                  },
                ],
              };
            });
          }
        }
        if (jobIds.length > 0)
          signalGenerationTracker.trackGroup(jobIds, label);
        if (show) {
          latest.current.refetchSignals();
          // A column just shown for the first time in this scope has no
          // subscription entry yet in the (possibly stale) cached list —
          // without this its bell stays missing until some unrelated
          // refetch happens to land.
          latest.current.refetchSubscriptions?.();
          toast.success(
            kind === 'standard' ? `Showing “${label}”` : `Added “${label}”`
          );
        } else {
          if (kind === 'personal') latest.current.refetchSignals();
          toast.success(
            kind === 'standard'
              ? `“${label}” is now hidden`
              : `“${label}” removed from ${activeViewId ? 'this view' : 'All accounts'}`,
            {
              description: activeViewId
                ? 'Only this view is affected.'
                : 'Only you can see this change.',
              action: {
                label: 'Undo',
                onClick: () => void toggle(id, kind, true),
              },
            }
          );
        }
      } catch (err) {
        if (!mountedRef.current) return;
        setOverride(k, undefined);
        const retry = {
          label: 'Retry',
          onClick: () => void toggle(id, kind, show),
        };
        if (isNoAccess(err)) {
          toast.error("You don't have access to change columns", {
            description: 'Ask your administrator for access.',
          });
        } else if (err instanceof ApiError && err.status === 404) {
          toast.error(`“${label}” is no longer available`, {
            description: 'The column list has been refreshed.',
          });
          latest.current.reload();
          latest.current.refetchSignals();
        } else if (err instanceof ApiError && err.status === 0) {
          toast.error("Couldn't reach the server", {
            description: `“${label}” wasn't changed.`,
            action: retry,
          });
        } else {
          toast.error("Couldn't update columns", {
            description: err instanceof Error ? err.message : undefined,
            action: retry,
          });
        }
      } finally {
        markPending(k, false);
      }
    },
    [patchConfig]
  );

  return {
    options,
    visibleColumns,
    pending,
    isLoading,
    error,
    reload,
    toggle,
  };
}
