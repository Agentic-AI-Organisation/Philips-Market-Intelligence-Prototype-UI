import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { accountViewsApi, type AccountViewSummary } from '~/api/accountViews';

export const ACCOUNT_VIEWS_QUERY_KEY = ['accountViews'] as const;

export interface AccountViewsData {
  items: AccountViewSummary[];
  defaultViewId: string | null;
}

// Exported so main.tsx can prefetch this in the background right after
// login, and chain into prefetching the default view's first accounts
// page once its id is known (see main.tsx).
export async function fetchAccountViews(): Promise<AccountViewsData> {
  const [items, defaultViewId] = await Promise.all([
    accountViewsApi.listViews(),
    accountViewsApi.getDefaultView(),
  ]);
  return { items, defaultViewId };
}

/**
 * This user's saved Accounts-page views (the main "All accounts" view
 * itself isn't one of these — it's always available, unconditionally),
 * plus which one (if any) should open by default. Cached under
 * ACCOUNT_VIEWS_QUERY_KEY — safe to prefetch in the background right after
 * login (see main.tsx), since it's the same for every session regardless
 * of which account/view the user ends up picking. Reloaded after any
 * create/rename/delete so the switcher stays in sync; `defaultResolved`
 * flips true exactly once the first default-view lookup finishes (success
 * or failure), so a caller can delay applying it until it's actually
 * known, instead of flashing "All accounts" first.
 */
export function useAccountViews() {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ACCOUNT_VIEWS_QUERY_KEY,
    queryFn: fetchAccountViews,
  });

  // The cache is written inside mutationFn (not onSuccess), so it's already
  // updated when the promise setDefault returns resolves.
  const setDefaultMutation = useMutation({
    mutationFn: async (viewId: string | null) => {
      await accountViewsApi.setDefaultView(viewId);
      queryClient.setQueryData<AccountViewsData>(
        ACCOUNT_VIEWS_QUERY_KEY,
        (prev) => (prev ? { ...prev, defaultViewId: viewId } : prev)
      );
    },
  });

  const reload = () => {
    void queryClient.invalidateQueries({ queryKey: ACCOUNT_VIEWS_QUERY_KEY });
  };

  return {
    items: query.data?.items ?? [],
    defaultViewId: query.data?.defaultViewId ?? null,
    // isPending is React Query's "no data yet" flag — true only before the
    // very first fetch settles (success or failure), matching this hook's
    // original loading/defaultResolved meaning exactly.
    defaultResolved: !query.isPending,
    loading: query.isPending,
    error: query.error
      ? query.error instanceof Error
        ? query.error.message
        : 'Failed to load views'
      : null,
    reload,
    setDefault: setDefaultMutation.mutateAsync,
  };
}
