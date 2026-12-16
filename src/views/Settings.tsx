import {
  CalendarClock,
  DatabaseZap,
  FileText,
  Lock,
  MessageSquareText,
  Radio,
} from 'lucide-react';
import { NavLink, Navigate, Outlet, useLocation } from '~/prototype/router';

import { Toaster } from '~/components/admin/Toasts';
import {
  SCHEDULING_ADMIN_ROLE,
  useIsChatAdmin,
  useIsSchedulingAdmin,
} from '~/utils/adminRole';

// One entry per settings section — adding a future section means appending
// here plus a child route in src/routes/index.tsx. Account Signals has its own
// tab bar (Standard Columns / Refresh Schedule / Notification Schedule) in
// src/pages/AccountSignals.tsx.
const SECTIONS = [
  { id: 'research', label: 'Research configurations', icon: CalendarClock },
  { id: 'account-signals', label: 'Account Signals', icon: Radio },
  { id: 'adl-sync', label: 'ADL sync', icon: DatabaseZap },
  { id: 'system-prompts', label: 'System prompts', icon: MessageSquareText },
  { id: 'documents', label: 'Documents', icon: FileText },
] as const;

/** Sections shown greyed out in the menu, reachable only by their URL. */
const URL_ONLY_SECTIONS: ReadonlySet<string> = new Set(['documents']);

export function AccessDeniedPanel({ role }: { role: string }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-xl border border-gray-200 bg-white px-6 py-14 text-center">
      <span className="flex h-10 w-10 items-center justify-center rounded-full bg-gray-100 text-gray-500">
        <Lock size={20} aria-hidden="true" />
      </span>
      <h2 className="text-base font-semibold text-gray-900">
        Restricted to administrators
      </h2>
      <p className="max-w-sm text-sm text-gray-500">
        This section requires the {role} role. Ask your administrator for
        access.
      </p>
    </div>
  );
}

export function SettingsIndexRedirect() {
  const isSchedulingAdmin = useIsSchedulingAdmin();
  const isChatAdmin = useIsChatAdmin();
  if (isSchedulingAdmin === false && isChatAdmin !== false) {
    return <Navigate to="system-prompts" replace />;
  }
  return <Navigate to="research" replace />;
}

export function Settings() {
  const isSchedulingAdmin = useIsSchedulingAdmin();
  const isChatAdmin = useIsChatAdmin();
  const { pathname } = useLocation();

  return (
    // Side gutter comes from Layout's <main> (16px), like every page.
    <div className="flex flex-col gap-1">
      {/* Page heading on its own row, so the menu and the section below it
          start on the same line. */}
      <h1 className="text-lg leading-5 font-semibold text-gray-900">
        Settings
      </h1>
      {isSchedulingAdmin === false && isChatAdmin === false ? (
        <AccessDeniedPanel role={SCHEDULING_ADMIN_ROLE} />
      ) : (
        <div className="flex flex-col gap-3 md:flex-row md:items-start">
          {/* Only the menu sticks while the section scrolls. */}
          <div className="md:sticky md:top-6 md:w-56 md:shrink-0">
            <nav
              aria-label="Settings sections"
              className="flex gap-1 overflow-x-auto rounded-xl border border-gray-200 bg-white p-1.5 md:flex-col"
            >
              {SECTIONS.filter((section) =>
                section.id === 'system-prompts'
                  ? isChatAdmin !== false
                  : isSchedulingAdmin !== false
              ).map((section) => {
                const Icon = section.icon;
                // Documents isn't clickable yet: it opens only from its URL
                // (#/settings/documents), and then shows as the active item.
                if (
                  URL_ONLY_SECTIONS.has(section.id) &&
                  !pathname.startsWith(`/settings/${section.id}`)
                ) {
                  return (
                    <span
                      key={section.id}
                      aria-disabled="true"
                      title="Coming soon"
                      className="flex cursor-not-allowed items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium whitespace-nowrap text-gray-400"
                    >
                      <Icon size={18} aria-hidden="true" />
                      {section.label}
                    </span>
                  );
                }
                return (
                  <NavLink
                    key={section.id}
                    to={`/settings/${section.id}`}
                    className={({ isActive }) =>
                      `flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium whitespace-nowrap transition-colors outline-hidden focus-visible:ring-2 focus-visible:ring-brand-500 ${
                        isActive
                          ? // Left accent bar like the main sidebar, only when
                            // the menu is vertical (it's a horizontal row below md).
                            'bg-brand-50 text-brand-700 md:shadow-[inset_3px_0_0_0_rgb(var(--color-brand-600))]'
                          : 'text-gray-600 hover:bg-gray-50 hover:text-gray-900'
                      }`
                    }
                  >
                    <Icon size={18} aria-hidden="true" />
                    {section.label}
                  </NavLink>
                );
              })}
            </nav>
          </div>
          {/* Keyed by section (not the full path) so switching sections
              animates, while a section's own tabs animate themselves. */}
          <div
            key={pathname.split('/')[2] ?? ''}
            className="min-w-0 flex-1 animate-tab-in"
          >
            <Outlet />
          </div>
        </div>
      )}

      <Toaster />
    </div>
  );
}
