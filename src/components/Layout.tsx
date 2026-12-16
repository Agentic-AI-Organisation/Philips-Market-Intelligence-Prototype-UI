import { Outlet, useLocation } from '~/prototype/router';

import { useClientContext } from '~/context/ClientContext';

import { Footer } from './Footer';
import { Sidebar } from './Sidebar';
import { Topbar } from './Topbar';

export function Layout() {
  const { error } = useClientContext();
  const location = useLocation();
  const isChatAssistant = location.pathname.startsWith('/chat-assistant');

  return (
    <div className="flex h-full bg-canvas">
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <Topbar />
        {isChatAssistant ? (
          // Full-bleed workspace (ChatGPT-style): no outer frame or padding.
          <main className="flex flex-1 flex-col overflow-hidden bg-white">
            {error && (
              <div className="m-3 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700">
                Couldn't reach the Research Agent API: {error}. Is it running at
                the configured API_BASE_URL?
              </div>
            )}
            <Outlet />
          </main>
        ) : (
          // Page padding in one place, so all pages line up: 12px top, 16px sides/bottom.
          <main className="flex flex-1 flex-col overflow-y-auto px-4 pt-3 pb-4">
            {error && (
              <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                Couldn't reach the Research Agent API: {error}. Is it running at
                the configured API_BASE_URL?
              </div>
            )}
            <Outlet />
            <div className="-mx-4 -mb-4 mt-auto pt-6">
              <Footer />
            </div>
          </main>
        )}
      </div>
    </div>
  );
}
