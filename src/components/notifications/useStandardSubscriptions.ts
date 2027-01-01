import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, type Dispatch, type SetStateAction } from 'react';

import {
  notificationSubscriptionsApi,
  type StandardSubscription,
} from '~/api/notificationSubscriptions';

import type { SubscriptionItem } from './types';
import { loadErrorMessage, useOptimisticToggle } from './useOptimisticToggle';

const SUBSCRIPTIONS_QUERY_KEY = ['subscriptions'] as const;

/**
 * Standard + personal signals: GET /notification-subscriptions + PATCH
 * enable/disable. One subscription flag per (user, signal) — the same
 * flag regardless of which view (or "All accounts") is open when it's
 * toggled; who actually gets notified is a dynamic function of where the
 * signal is currently visible (computed server-side), not a second stored
 * flag here. With `enabled: false` nothing is fetched and no items are
 * returned — used to keep admins from loading subscriptions at all.
 *
 * Cached under a fixed key (no longer per-view) — once fetched, every view
 * and "All accounts" alike read from the same cache entry instead of
 * refetching on every switch.
 */
export function useStandardSubscriptions({
  enabled = true,
}: { enabled?: boolean } = {}) {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: SUBSCRIPTIONS_QUERY_KEY,
    queryFn: () => notificationSubscriptionsApi.list(),
    enabled,
  });

  const subscriptions = useMemo(
    () => (enabled ? (query.data ?? []) : []),
    [enabled, query.data]
  );

  const reload = () => {
    void queryClient.invalidateQueries({ queryKey: SUBSCRIPTIONS_QUERY_KEY });
  };

  // Adapts useOptimisticToggle's plain useState-shaped setter onto the
  // query cache, so its existing optimistic-update/rollback logic patches
  // React Query's cache instead of local component state.
  const setSubscriptions: Dispatch<SetStateAction<StandardSubscription[]>> = (
    update
  ) => {
    queryClient.setQueryData<StandardSubscription[]>(
      SUBSCRIPTIONS_QUERY_KEY,
      (prev) => {
        if (!prev) return prev;
        return typeof update === 'function' ? update(prev) : update;
      }
    );
  };

  const { pending, toggle } = useOptimisticToggle<StandardSubscription>({
    items: subscriptions,
    setItems: setSubscriptions,
    getKey: (s) => s.signal_title,
    getEnabled: (s) => s.is_enabled,
    withEnabled: (s, is_enabled) => ({ ...s, is_enabled }),
    commit: async (s, next) => {
      const saved = next
        ? await notificationSubscriptionsApi.enable(s.signal_title)
        : await notificationSubscriptionsApi.disable(s.signal_title);
      return typeof saved?.is_enabled === 'boolean' ? saved.is_enabled : next;
    },
    labelOf: (s) => s.signal_title,
    onNotFound: reload,
  });

  const items = useMemo<SubscriptionItem[]>(
    () =>
      subscriptions.map((s) => ({
        key: s.signal_title,
        title: s.signal_title,
        enabled: s.is_enabled,
        pending: pending.has(s.signal_title),
      })),
    [subscriptions, pending]
  );

  return {
    items,
    // Mirrors the old useState(enabled)-seeded isLoading exactly: when
    // disabled, this was never loading in the first place.
    isLoading: enabled && query.isPending,
    error: query.error
      ? loadErrorMessage(query.error, 'Failed to load subscriptions')
      : null,
    reload,
    toggle,
  };
}
