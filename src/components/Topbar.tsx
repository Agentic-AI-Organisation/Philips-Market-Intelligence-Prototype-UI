import { FileCog, Loader2, RefreshCw, ShieldCheck } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { toast } from '~/components/admin/toast';
import { SMART_COLUMNS_REFRESHED_EVENT } from '~/prototype/events';
import { axiosInstance } from '~/utils/apiClient';

import { useAccount } from '~/prototype/msal';
import { useRole } from '~/prototype/roles';

import { UserAvatar } from './UserAvatar';

// Same look as the real Topbar (avatar + name). Prototype-only addition:
// clicking the name opens "Prototype controls" to switch the admin role, so
// the admin-only Settings sections can be demoed both ways.
export function Topbar() {
  const account = useAccount();
  const { isAdmin, setIsAdmin, isSuperUser, setIsSuperUser } = useRole();
  const [open, setOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  // Prototype-only: runs the scheduled custom smart column refresh now, so
  // document changes ("used from the next refresh") can be shown.
  async function refreshSmartColumns() {
    setRefreshing(true);
    try {
      await axiosInstance.post('/prototype/refresh-smart-columns');
      toast.success('Smart column refresh started', {
        description: 'Standard and custom smart columns update in about 8 seconds.',
      });
      window.setTimeout(() => {
        window.dispatchEvent(new Event(SMART_COLUMNS_REFRESHED_EVENT));
        setRefreshing(false);
        toast.success('Smart columns refreshed');
      }, 8_500);
    } catch {
      setRefreshing(false);
      toast.error("Couldn't start the refresh");
    }
  }
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <header className="relative z-[100] flex h-14 items-center justify-end border-b border-gray-200 bg-white px-6">
      <div ref={ref} className="relative">
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-haspopup="menu"
          aria-expanded={open}
          className="flex items-center gap-3 rounded-lg outline-hidden focus-visible:ring-2 focus-visible:ring-brand-500"
        >
          <UserAvatar name={account?.name} />
          <span className="text-sm font-medium text-gray-700">
            {account?.name ?? 'John Doe'}
          </span>
        </button>
        {open && (
          <div
            role="menu"
            className="absolute right-0 top-full mt-2 w-72 rounded-xl border border-gray-200 bg-white p-2 shadow-lg"
          >
            <p className="px-2 pb-1.5 pt-1 text-xs font-semibold uppercase tracking-wide text-gray-500">
              Prototype controls
            </p>
            <label className="flex cursor-pointer items-center gap-3 rounded-lg px-2 py-2 text-sm text-gray-700 hover:bg-gray-50">
              <ShieldCheck size={16} className="text-brand-600" aria-hidden="true" />
              <span className="flex-1">Admin role (acc_int.admin)</span>
              <input
                type="checkbox"
                checked={isAdmin}
                onChange={(e) => setIsAdmin(e.target.checked)}
                className="h-4 w-4 accent-brand-600"
              />
            </label>
            <label className="flex cursor-pointer items-center gap-3 rounded-lg px-2 py-2 text-sm text-gray-700 hover:bg-gray-50">
              <FileCog size={16} className="text-brand-600" aria-hidden="true" />
              <span className="flex-1">Super user (acc_int.superuser)</span>
              <input
                type="checkbox"
                checked={isSuperUser}
                onChange={(e) => setIsSuperUser(e.target.checked)}
                className="h-4 w-4 accent-brand-600"
              />
            </label>
            <p className="px-2 pb-1 pt-1.5 text-xs text-gray-500">
              Turn both off to see the app as a regular user: Settings is
              hidden and admin-only actions are denied. A super user has the
              admin&apos;s document rights only (Settings → Documents, and
              edit or delete anyone&apos;s documents).
            </p>
            <div className="my-2 border-t border-gray-100" />
            <button
              type="button"
              onClick={() => void refreshSmartColumns()}
              disabled={refreshing}
              className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left text-sm text-gray-700 hover:bg-gray-50 disabled:opacity-60"
            >
              {refreshing ? (
                <Loader2 size={16} className="animate-spin text-brand-600" aria-hidden="true" />
              ) : (
                <RefreshCw size={16} className="text-brand-600" aria-hidden="true" />
              )}
              <span className="flex-1">
                {refreshing ? 'Refreshing smart columns…' : 'Refresh smart columns now'}
              </span>
            </button>
            <p className="px-2 pb-1 pt-0.5 text-xs text-gray-500">
              Simulates the scheduled refresh, so smart columns pick up
              document changes.
            </p>
          </div>
        )}
      </div>
    </header>
  );
}
