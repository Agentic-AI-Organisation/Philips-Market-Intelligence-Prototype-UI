import {
  Building2,
  ChevronDown,
  UserPlus,
  Users,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

export type AddAccountsFlow = 'philips' | 'custom';

const MENU_WIDTH = 220;

/**
 * The menu's items. Custom accounts are not released yet: the item shows as
 * greyed out with a `disabled` attribute, and that attribute is the only
 * thing stopping it — a developer can delete it in DevTools → Elements to
 * use the item (it comes back each time the menu opens).
 */
const ITEMS: {
  flow: AddAccountsFlow;
  label: string;
  icon: LucideIcon;
  /** Shown greyed out, not selectable yet. */
  disabled?: boolean;
}[] = [
  { flow: 'philips', label: 'Philips accounts', icon: Building2 },
  { flow: 'custom', label: 'Custom accounts', icon: Users, disabled: true },
];

/**
 * "Add accounts ▾" button — opens a dropdown with the two ways to add
 * accounts (Philips accounts: territory + all Salesforce accounts; Custom
 * accounts: browse/add user-created accounts). Same portalled/positioned/
 * outside-click-closes pattern as ColumnHeaderMenu.tsx, just with a labeled
 * trigger instead of a "⋮" icon.
 */
export function AddAccountsMenu({
  onSelect,
}: {
  onSelect: (flow: AddAccountsFlow) => void;
}) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState({ top: 0, left: 0 });
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuId = useId();

  // "Coming soon" items get a real `disabled` attribute set on the element,
  // not through React: React would also block their clicks itself, so
  // deleting the attribute in DevTools → Elements wouldn't enable them.
  useLayoutEffect(() => {
    if (!open) return;
    menuRef.current
      ?.querySelectorAll<HTMLButtonElement>('[data-coming-soon]')
      .forEach((b) => {
        b.disabled = true;
      });
  }, [open]);

  useLayoutEffect(() => {
    if (!open || !buttonRef.current) return;
    const r = buttonRef.current.getBoundingClientRect();
    const viewportW = document.documentElement.clientWidth || window.innerWidth;
    setPos({
      top: r.bottom + 4,
      left: Math.max(8, Math.min(r.left, viewportW - MENU_WIDTH - 8)),
    });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    menuRef.current
      ?.querySelector<HTMLButtonElement>('[role="menuitem"]:not(:disabled)')
      ?.focus();
    const close = () => setOpen(false);
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (
        !menuRef.current?.contains(target) &&
        !buttonRef.current?.contains(target)
      ) {
        close();
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        close();
        buttonRef.current?.focus();
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('scroll', close, { capture: true });
    window.addEventListener('resize', close);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('scroll', close, { capture: true });
      window.removeEventListener('resize', close);
    };
  }, [open]);

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen((o) => !o)}
        className="flex h-8 items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-2.5 text-xs font-medium text-gray-700 outline-hidden hover:bg-gray-50 focus-visible:ring-2 focus-visible:ring-brand-500"
      >
        <UserPlus size={14} aria-hidden="true" />
        Add accounts
        <ChevronDown size={14} aria-hidden="true" />
      </button>
      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={menuRef}
            id={menuId}
            role="menu"
            aria-label="Add accounts options"
            style={{
              position: 'fixed',
              top: pos.top,
              left: pos.left,
              width: MENU_WIDTH,
              zIndex: 95,
            }}
            className="animate-popover-in rounded-lg border border-gray-200 bg-white p-1 shadow-lg"
          >
            {ITEMS.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.flow}
                  type="button"
                  role="menuitem"
                  data-coming-soon={item.disabled ? 'true' : undefined}
                  // No check of item.disabled here: the button's disabled
                  // attribute alone blocks the click (see ITEMS).
                  onClick={() => {
                    setOpen(false);
                    onSelect(item.flow);
                  }}
                  className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-sm font-normal text-gray-700 outline-hidden hover:bg-gray-100 focus-visible:bg-gray-100 disabled:cursor-not-allowed disabled:text-gray-400 disabled:hover:bg-transparent"
                >
                  <Icon size={14} aria-hidden="true" />
                  {item.label}
                </button>
              );
            })}
          </div>,
          document.body
        )}
    </>
  );
}
