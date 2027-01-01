import {
  Bot,
  Building2,
  ChevronsLeft,
  House,
  Settings as SettingsIcon,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, NavLink } from '~/prototype/router';

const philipsLogo = '/Philips_logo.png';
import { useIsChatAdmin, useIsSchedulingAdmin } from '~/utils/adminRole';
import { prefersReducedMotion, SIDEBAR_CLOSE_MS } from '~/utils/motion';

interface NavItem {
  to: string;
  label: string;
  icon: typeof Building2;
  end: boolean;
  soon?: boolean;
  disabled?: boolean;
}

// Overview is disabled for now (see src/pages/Overview.tsx) and intentionally
// left out here — add it back as the first entry to bring its tab back.
// The logo always links to the Home landing page.
const NAV_ITEMS: NavItem[] = [
  // Home: the signed-in user's Insights feed (GET /insights).
  { to: '/home', label: 'Home', icon: House, end: true, soon: false },
  {
    to: '/accounts',
    label: 'Accounts',
    icon: Building2,
    end: true,
    soon: false,
  },
  // Iris Assistant — multi-chat sidebar (pinned + recents), account-locked
  // conversation view, driven by the chatquery-api chat endpoints.
  {
    to: '/chat-assistant',
    label: 'Chat Assistant',
    icon: Bot,
    end: true,
    soon: false,
  },
];

export function Sidebar() {
  const isSchedulingAdmin = useIsSchedulingAdmin();
  const isChatAdmin = useIsChatAdmin();
  const [collapsed, setCollapsed] = useState(false);
  // While closing, the labels stay on screen and fade out as the width
  // shrinks; only then does the layout switch to the centred icon rail.
  const [closing, setClosing] = useState(false);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(closeTimerRef.current), []);
  const toggle = () => {
    clearTimeout(closeTimerRef.current);
    if (collapsed) {
      setClosing(false);
      setCollapsed(false);
      return;
    }
    setCollapsed(true);
    if (prefersReducedMotion()) return;
    setClosing(true);
    closeTimerRef.current = setTimeout(
      () => setClosing(false),
      SIDEBAR_CLOSE_MS
    );
  };
  const showLabels = !collapsed || closing;
  const narrow = collapsed && !closing;
  const labelMotion = closing ? 'animate-fade-out' : 'animate-fade-in';

  // Publish the sidebar width so overlays (e.g. the expanded PanelChat) can
  // size themselves to the space beside it.
  useEffect(() => {
    document.documentElement.style.setProperty(
      '--sidebar-width',
      collapsed ? '4rem' : '15rem'
    );
  }, [collapsed]);
  // Show the button unless we know the user has neither role — never flicker
  // it while either account check is still resolving.
  return (
    <aside
      className={`relative flex h-full flex-col border-r border-gray-200 bg-white transition-[width] duration-slow ease-emphasized ${
        collapsed ? 'w-16' : 'w-60'
      }`}
    >
      {/* z-40: above page overlays such as the Accounts loading veil (z-30),
          which cover the page gutter this button overlaps; below dialogs. */}
      <button
        type="button"
        onClick={toggle}
        title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        aria-expanded={!collapsed}
        className="absolute -right-3 top-16 z-40 flex h-6 w-6 items-center justify-center rounded-full border border-gray-200 bg-white text-gray-500 hover:bg-gray-50 hover:text-gray-900"
      >
        {/* One icon that turns around, instead of swapping two icons. */}
        <ChevronsLeft
          size={14}
          aria-hidden="true"
          className={`transition-transform duration-slow ease-emphasized ${
            collapsed ? 'rotate-180' : ''
          }`}
        />
      </button>
      <Link
        to="/home"
        className={`flex h-14 items-center gap-2 border-b border-gray-200 ${
          narrow ? 'justify-center px-2' : 'px-5'
        }`}
      >
        <div className="flex h-8 w-8 shrink-0 items-center justify-center">
          <img
            src={philipsLogo}
            alt="Philips logo"
            className="h-7 w-7 object-contain"
          />
        </div>
        {showLabels && (
          <div className={`flex min-w-0 flex-col leading-tight ${labelMotion}`}>
            <span className="text-[11px] font-bold uppercase tracking-wider text-brand-600">
              PHILIPS
            </span>
            <span className="truncate text-sm font-semibold tracking-tight whitespace-nowrap text-gray-900">
              Account <span className="text-brand-600">Intelligence</span>
            </span>
          </div>
        )}
      </Link>
      <nav className="flex-1 space-y-1 px-3 py-4">
        {NAV_ITEMS.map(({ to, label, icon: Icon, end, soon, disabled }) => {
          if (soon) {
            return (
              <span
                key={to}
                title={collapsed ? label : 'Coming soon'}
                aria-disabled="true"
                className={`flex cursor-not-allowed items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-gray-400 ${
                  narrow ? 'justify-center' : ''
                }`}
              >
                <Icon size={18} />
                {showLabels && (
                  <span className={`flex-1 truncate ${labelMotion}`}>
                    {label}
                  </span>
                )}
              </span>
            );
          }

          const isItemDisabled = Boolean(disabled);

          return (
            <NavLink
              key={to}
              to={to}
              end={end}
              title={collapsed ? label : undefined}
              aria-label={label}
              aria-disabled={isItemDisabled ? 'true' : undefined}
              data-disabled={isItemDisabled ? 'true' : undefined}
              onClick={(e) => {
                const target = e.currentTarget;
                if (
                  target.hasAttribute('disabled') ||
                  target.getAttribute('aria-disabled') === 'true' ||
                  target.getAttribute('data-disabled') === 'true'
                ) {
                  e.preventDefault();
                }
              }}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                  narrow ? 'justify-center' : ''
                } ${
                  isActive
                    ? 'bg-brand-50 text-brand-700'
                    : 'text-gray-600 hover:bg-gray-100 hover:text-gray-900'
                } [&[aria-disabled="true"]]:opacity-50 [&[aria-disabled="true"]]:cursor-not-allowed [&[aria-disabled="true"]]:text-gray-400 [&[aria-disabled="true"]]:hover:bg-transparent [&[aria-disabled="true"]]:hover:text-gray-400 [&[data-disabled="true"]]:opacity-50 [&[data-disabled="true"]]:cursor-not-allowed [&[data-disabled="true"]]:text-gray-400 [&[data-disabled="true"]]:hover:bg-transparent [&[data-disabled="true"]]:hover:text-gray-400`
              }
            >
              <Icon size={18} />
              {showLabels && (
                <span className={`flex-1 truncate ${labelMotion}`}>
                  {label}
                </span>
              )}
            </NavLink>
          );
        })}
      </nav>
      {!(isSchedulingAdmin === false && isChatAdmin === false) && (
        <div className="flex h-[53px] items-center border-t border-gray-200 px-3">
          <NavLink
            to="/settings"
            title={collapsed ? 'Settings' : undefined}
            aria-label="Settings"
            className={({ isActive }) =>
              `flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                narrow ? 'justify-center' : ''
              } ${
                isActive
                  ? 'bg-brand-50 text-brand-700'
                  : 'text-gray-600 hover:bg-gray-100 hover:text-gray-900'
              }`
            }
          >
            <SettingsIcon size={18} />
            {showLabels && (
              <span className={`truncate ${labelMotion}`}>Settings</span>
            )}
          </NavLink>
        </div>
      )}
    </aside>
  );
}
