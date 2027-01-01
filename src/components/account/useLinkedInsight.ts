import { useQuery } from '@tanstack/react-query';
import { useCallback } from 'react';

import { ApiError } from '~/api/client';
import type { InsightItem, InsightsService } from '~/api/insights';
import { useAppQueryClient } from '~/utils/useCachedQuery';

export type LinkedInsight =
  | { status: 'none' }
  | { status: 'loading' }
  | { status: 'ready'; insight: InsightItem }
  /** Unknown id, not the caller's, or about another account. */
  | { status: 'unavailable' }
  | { status: 'error'; message: string };

/** The `?insight=` value as an insight id, or null if it isn't one. */
export function parseInsightId(raw: string | null | undefined) {
  if (!raw || !/^\d+$/.test(raw)) return null;
  const id = Number(raw);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

/**
 * The insight open on the Account page, from ?insight= — a row the user
 * clicked, a refresh, or a link (e.g. "View insight" in a notification
 * email: #/accounts/{accountId}?tab=insights&insight={id}).
 * `clicked` is the row just clicked: it shows at once, without a fetch (the
 * dialog refreshes it itself).
 * GET /insights/{id} decides access: it 404s unless the insight was sent to
 * the caller and its account is in their territory. One for a different
 * account than the page's is treated the same way.
 */
export function useLinkedInsight(
  service: InsightsService,
  rawId: string | null | undefined,
  accountId: string,
  clicked?: InsightItem | null
) {
  const id = rawId ? parseInsightId(rawId) : null;
  const usesClicked =
    id !== null && clicked?.id === id && clicked.account_id === accountId;
  const client = useAppQueryClient();
  const query = useQuery(
    {
      queryKey: ['insight', id],
      queryFn: () => service.get(id as number),
      enabled: id !== null && !usesClicked,
    },
    client
  );

  let state: LinkedInsight;
  if (!rawId) state = { status: 'none' };
  else if (id === null) state = { status: 'unavailable' };
  else if (usesClicked) state = { status: 'ready', insight: clicked };
  else if (query.data) {
    state =
      query.data.account_id === accountId
        ? { status: 'ready', insight: query.data }
        : { status: 'unavailable' };
  } else if (query.error) {
    const err = query.error;
    state =
      err instanceof ApiError && err.status === 404
        ? { status: 'unavailable' }
        : {
            status: 'error',
            message:
              err instanceof Error && err.message
                ? err.message
                : 'Something went wrong.',
          };
  } else state = { status: 'loading' };

  const { refetch } = query;
  const retry = useCallback(() => {
    void refetch();
  }, [refetch]);

  return { state, retry };
}
