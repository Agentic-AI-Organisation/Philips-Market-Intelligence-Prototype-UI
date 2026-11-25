import { useEffect, useMemo, useState } from 'react';

import {
  notificationSubscriptionsApi,
  type StandardSubscription,
} from '~/api/notificationSubscriptions';

import type { SubscriptionItem } from './types';
import { loadErrorMessage, useOptimisticToggle } from './useOptimisticToggle';

/**
 * Standard signals: GET /notification-subscriptions + PATCH enable/disable.
 * With `enabled: false` nothing is fetched and no items are returned — used
 * to keep admins from loading subscriptions at all.
 */
export function useStandardSubscriptions({ enabled = true } = {}) {
  const [subscriptions, setSubscriptions] = useState<StandardSubscription[]>(
    []
  );
  const [isLoading, setIsLoading] = useState(enabled);
  const [error, setError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    if (!enabled) {
      setSubscriptions([]);
      setError(null);
      setIsLoading(false);
      return;
    }
    let cancelled = false;
    setIsLoading(true);
    setError(null);
    notificationSubscriptionsApi
      .list()
      .then((list) => {
        if (cancelled) return;
        setSubscriptions(list);
        setIsLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(loadErrorMessage(err, 'Failed to load subscriptions'));
        setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [enabled, refreshKey]);

  const reload = () => setRefreshKey((k) => k + 1);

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

  return { items, isLoading, error, reload, toggle };
}
