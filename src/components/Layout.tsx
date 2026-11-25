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
    <div className="flex h-full bg-gray-50">
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <Topbar />
        {isChatAssistant ? (
          <main className="flex flex-1 flex-col overflow-hidden bg-slate-100 p-2.5 sm:p-3.5">
            {error && (
              <div className="mb-3 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700">
                Couldn't reach the Research Agent API: {error}. Is it running at
                the configured API_BASE_URL?
              </div>
            )}
            <Outlet />
          </main>
        ) : (
          <main className="flex flex-1 flex-col overflow-y-auto p-6">
            {error && (
              <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                Couldn't reach the Research Agent API: {error}. Is it running at
                the configured API_BASE_URL?
              </div>
            )}
            <Outlet />
            <div className="-mx-6 -mb-6 mt-auto pt-6">
              <Footer />
            </div>
          </main>
        )}
      </div>
    </div>
  );
}
