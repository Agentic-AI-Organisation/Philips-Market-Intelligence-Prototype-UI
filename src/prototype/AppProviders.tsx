'use client';

/**
 * Prototype equivalent of the real UI's App.tsx + ScreenContainer + Layout
 * route: the same providers (ClientProvider, ChatStoreProvider), the same
 * 100vh column wrapper, and the same <Layout> shell, with the current Next.js
 * route rendered where the real app's router <Outlet /> would be.
 *
 * Everything renders client-side only (like the real Vite SPA), so ported
 * code that touches window/localStorage during render keeps working.
 */

import { Suspense, useEffect, useState, type ReactNode } from 'react';

import { Layout } from '~/components/Layout';
import { ChatStoreProvider } from '~/context/ChatStoreContext';
import { ClientProvider } from '~/context/ClientContext';

import { RoleProvider } from './roles';
import { OutletProvider } from './router';

export function AppProviders({ children }: { children: ReactNode }) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!mounted) return null;

  return (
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
  );
}
