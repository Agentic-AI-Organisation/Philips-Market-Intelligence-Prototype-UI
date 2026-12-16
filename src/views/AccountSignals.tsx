import { NavLink, Outlet, useLocation } from '~/prototype/router';

// Same tab bar as Research configurations (ResearchScheduling.tsx), but each
// tab is its own route under /settings/account-signals so links survive a
// refresh. Routes live in src/routes/index.tsx.
const TABS: { id: string; label: string; disabled?: boolean }[] = [
  { id: 'standard-columns', label: 'Standard Columns' },
  { id: 'refresh-schedule', label: 'Refresh Schedule' },
  { id: 'notification-schedule', label: 'Notification Schedule' },
];

const TAB_CLASS =
  'rounded-lg px-3.5 py-2 text-sm font-medium whitespace-nowrap transition-colors outline-hidden focus-visible:ring-2 focus-visible:ring-brand-500';

export function AccountSignals() {
  const { pathname } = useLocation();

  return (
    <div className="flex w-full flex-col gap-3">
      <nav
        aria-label="Account Signals sections"
        className="flex gap-2 overflow-x-auto rounded-xl border border-gray-200 bg-white p-1.5"
      >
        {TABS.map((t) =>
          t.disabled ? (
            <span
              key={t.id}
              aria-disabled="true"
              title="Coming soon"
              className={`${TAB_CLASS} cursor-not-allowed text-gray-400`}
            >
              {t.label}
            </span>
          ) : (
            <NavLink
              key={t.id}
              to={`/settings/account-signals/${t.id}`}
              className={({ isActive }) =>
                `${TAB_CLASS} ${
                  isActive
                    ? 'bg-brand-600 text-white'
                    : 'text-gray-600 hover:bg-gray-100'
                }`
              }
            >
              {t.label}
            </NavLink>
          )
        )}
      </nav>

      {/* Keyed by route so the entry animation replays on every tab switch. */}
      <div key={pathname} className="animate-tab-in">
        <Outlet />
      </div>
    </div>
  );
}
