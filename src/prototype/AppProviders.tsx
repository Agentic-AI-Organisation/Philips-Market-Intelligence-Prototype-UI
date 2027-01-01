'use client';

/**
 * Prototype equivalent of the real UI's main.tsx + App.tsx + ScreenContainer
 * + Layout route: the same providers (QueryClientProvider, ClientProvider,
 * ChatStoreProvider), the same background prefetch main.tsx runs after
 * sign-in, the same 100vh column wrapper, and the same <Layout> shell, with
 * the current Next.js route rendered where the real app's router <Outlet />
 * would be.
 *
 * Everything renders client-side only (like the real Vite SPA), so ported
 * code that touches window/localStorage during render keeps working.
 */

import { QueryClientProvider } from '@tanstack/react-query';
import { Suspense, useEffect, useState, type ReactNode } from 'react';

import { api, RESEARCH_GROUPS_QUERY_KEY } from '~/api/client';
import {
  ACCOUNT_VIEWS_QUERY_KEY,
  fetchAccountViews,
  type AccountViewsData,
} from '~/components/accounts/useAccountViews';
import {
  fetchSignalConfig,
  signalConfigQueryKey,
} from '~/components/columns/useViewColumns';
import { Layout } from '~/components/Layout';
import { ChatStoreProvider } from '~/context/ChatStoreContext';
import { ClientProvider } from '~/context/ClientContext';
import { queryClient } from '~/queryClient';
import { accountsPageQueryKey, fetchAccountsPageData } from '~/views/Accounts';

import { RoleProvider } from './roles';
import { OutletProvider } from './router';

// Same as the real UI's main.tsx prefetchInitialData(): data that is the
// same for every session, fetched once in the background at start-up.
let prefetched = false;
function prefetchInitialData() {
  if (prefetched) return;
  prefetched = true;
  void queryClient
    .prefetchQuery({
      queryKey: ACCOUNT_VIEWS_QUERY_KEY,
      queryFn: fetchAccountViews,
    })
    .then(() => {
      const viewsData = queryClient.getQueryData<AccountViewsData>(
        ACCOUNT_VIEWS_QUERY_KEY
      );
      const defaultViewId = viewsData?.defaultViewId ?? null;
      return queryClient.prefetchQuery({
        queryKey: accountsPageQueryKey(defaultViewId, 1, '', null, null),
        queryFn: () => fetchAccountsPageData(defaultViewId, 1, '', null, null),
      });
    })
    .catch(() => {});
  void queryClient
    .prefetchQuery({
      queryKey: signalConfigQueryKey(null),
      queryFn: () => fetchSignalConfig(null),
    })
    .catch(() => {});
  void queryClient
    .prefetchQuery({
      queryKey: RESEARCH_GROUPS_QUERY_KEY,
      queryFn: () => api.groups(),
    })
    .catch(() => {});
}

export function AppProviders({ children }: { children: ReactNode }) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
    prefetchInitialData();
  }, []);
  if (!mounted) return null;

  return (
    <QueryClientProvider client={queryClient}>
      <Suspense fallback={null}>
        <RoleProvider>
          <ClientProvider>
            <ChatStoreProvider>
              <div className="flex h-screen flex-col">
                <main className="grow overflow-hidden">
                  <OutletProvider outlet={children}>
                    <Layout />
                  </OutletProvider>
                </main>
              </div>
            </ChatStoreProvider>
          </ClientProvider>
        </RoleProvider>
      </Suspense>
    </QueryClientProvider>
  );
}
