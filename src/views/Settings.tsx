import {
  CalendarClock,
  FileText,
  Lock,
  MessageSquareText,
  Radio,
} from 'lucide-react';
import { NavLink, Navigate, Outlet } from '~/prototype/router';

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
  { id: 'system-prompts', label: 'System prompts', icon: MessageSquareText },
  { id: 'documents', label: 'Documents', icon: FileText },
] as const;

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

  return (
    // 30px side gutter (main's px-6 24px + mx 6px) — matches Accounts.
    <div className="mx-1.5 flex flex-col gap-5">
      <div>
        <h1 className="text-lg font-semibold text-gray-900">Settings</h1>
      </div>

      {isSchedulingAdmin === false && isChatAdmin === false ? (
        <AccessDeniedPanel role={SCHEDULING_ADMIN_ROLE} />
      ) : (
        <div className="flex flex-col gap-5 md:flex-row md:items-start">
          <nav
            aria-label="Settings sections"
            className="flex gap-1 overflow-x-auto rounded-xl border border-gray-200 bg-white p-1.5 md:sticky md:top-6 md:w-56 md:shrink-0 md:flex-col"
          >
            {SECTIONS.filter((section) =>
              section.id === 'system-prompts'
                ? isChatAdmin !== false
                : isSchedulingAdmin !== false
            ).map((section) => {
              const Icon = section.icon;
              return (
                <NavLink
                  key={section.id}
                  to={`/settings/${section.id}`}
                  className={({ isActive }) =>
                    `flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium whitespace-nowrap transition-colors outline-hidden focus-visible:ring-2 focus-visible:ring-brand-500 ${
                      isActive
                        ? 'bg-brand-50 text-brand-700'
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
          <div className="min-w-0 flex-1">
            <Outlet />
          </div>
        </div>
      )}

      <Toaster />
    </div>
  );
}
