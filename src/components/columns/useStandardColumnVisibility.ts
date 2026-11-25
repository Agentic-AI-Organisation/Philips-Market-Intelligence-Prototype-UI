import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { ApiError } from '~/api/client';
import { KNOWN_SIGNAL_TYPES, signalTypeLabel } from '~/api/signals';
import {
  standardColumnPreferencesApi,
  type AvailableStandardSignal,
} from '~/api/standardColumnPreferences';
import {
  buildColumnOptions,
  standardPromptsByTitle,
  visibleStandardColumnIds,
} from '~/api/standardColumnPreferencesMapping';
import { toast } from '~/components/admin/toast';

interface Options {
  /** The rows currently in the Accounts table (GET /account-signals). */
  signals: ReadonlyArray<{
    id?: unknown;
    signal_title?: unknown;
    signal_prompt?: unknown;
  }>;
  /** Refetch the table's signals — needed after showing a column, since
   *  its data was never loaded while it was hidden. */
  refetchSignals: () => void;
}

function isNoAccess(err: unknown) {
  return err instanceof ApiError && (err.status === 401 || err.status === 403);
}

/**
 * Per-user show/hide of standard smart columns. Hiding is optimistic: the
 * column leaves the table immediately and comes back if the save fails.
 * Showing waits for the save, then refetches the table's data.
 */
export function useStandardColumnVisibility({
  signals,
  refetchSignals,
}: Options) {
  const [hidden, setHidden] = useState<AvailableStandardSignal[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  // id -> visible: the user's latest choices, applied over the fetched data.
  const [overrides, setOverrides] = useState<ReadonlyMap<number, boolean>>(
    new Map()
  );
  const [pending, setPending] = useState<ReadonlySet<number>>(new Set());
  const pendingRef = useRef(new Set<number>());
  const mountedRef = useRef(false);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    setIsLoading(true);
    setError(null);
    standardColumnPreferencesApi
      .listHidden()
      .then((list) => {
        if (cancelled) return;
        setHidden(list);
        setIsLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(
          isNoAccess(err)
            ? "You don't have access to change columns."
            : err instanceof Error && err.message
              ? err.message
              : 'Failed to load columns'
        );
        setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [refreshKey]);

  const reload = useCallback(() => setRefreshKey((k) => k + 1), []);

  const visible = useMemo(() => visibleStandardColumnIds(signals), [signals]);
  const visiblePrompts = useMemo(
    () => standardPromptsByTitle(signals),
    [signals]
  );
  const options = useMemo(
    () =>
      buildColumnOptions(
        visible,
        hidden,
        overrides,
        KNOWN_SIGNAL_TYPES,
        visiblePrompts
      ),
    [visible, hidden, overrides, visiblePrompts]
  );
  /** Titles the table must leave out right now (hidden but maybe not yet refetched). */
  const hiddenTitles = useMemo(
    () => new Set(options.filter((o) => !o.visible).map((o) => o.title)),
    [options]
  );

  const latest = useRef({ options, refetchSignals, reload });
  latest.current = { options, refetchSignals, reload };

  const setOverride = (id: number, value: boolean | undefined) =>
    setOverrides((prev) => {
      const next = new Map(prev);
      if (value === undefined) next.delete(id);
      else next.set(id, value);
      return next;
    });

  const markPending = (id: number, on: boolean) => {
    if (on) pendingRef.current.add(id);
    else pendingRef.current.delete(id);
    if (mountedRef.current) setPending(new Set(pendingRef.current));
  };

  const toggle = useCallback(async (id: number, show: boolean) => {
    if (pendingRef.current.has(id)) return;
    const option = latest.current.options.find((o) => o.id === id);
    if (!option || option.visible === show) return;
    const label = signalTypeLabel(option.title);

    // Hide immediately; a shown column only appears once its data loads.
    if (!show) setOverride(id, false);
    markPending(id, true);
    try {
      if (show) await standardColumnPreferencesApi.show(id);
      else await standardColumnPreferencesApi.hide(id);
      if (!mountedRef.current) return;
      setOverride(id, show);
      if (show) {
        latest.current.refetchSignals();
        toast.success(`Showing “${label}”`);
      } else {
        toast.success(`“${label}” is now hidden`, {
          description: 'Only you can see this change.',
          action: { label: 'Undo', onClick: () => void toggle(id, true) },
        });
      }
      latest.current.reload();
    } catch (err) {
      if (!mountedRef.current) return;
      setOverride(id, undefined);
      const retry = { label: 'Retry', onClick: () => void toggle(id, show) };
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
      markPending(id, false);
    }
  }, []);

  return { options, hiddenTitles, pending, isLoading, error, reload, toggle };
}
