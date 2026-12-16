import { MoreVertical, type LucideIcon } from 'lucide-react';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

export interface ColumnMenuAction {
  label: string;
  icon: LucideIcon;
  onSelect: () => void;
  danger?: boolean;
  disabled?: boolean;
}

const MENU_WIDTH = 176;

/**
 * Vertical "⋮" button for an Accounts table column header. The menu is
 * portalled to <body> (the table scroller clips overflow) and closes on
 * outside click, Escape, scroll or resize.
 */
export function ColumnHeaderMenu({
  label,
  actions,
}: {
  /** Column name, for the button's accessible label. */
  label: string;
  actions: ColumnMenuAction[];
}) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState({ top: 0, left: 0 });
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuId = useId();

  useLayoutEffect(() => {
    if (!open || !buttonRef.current) return;
    const r = buttonRef.current.getBoundingClientRect();
    const viewportW = document.documentElement.clientWidth || window.innerWidth;
    setPos({
      top: r.bottom + 4,
      left: Math.max(
        8,
        Math.min(r.right - MENU_WIDTH, viewportW - MENU_WIDTH - 8)
      ),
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

  if (actions.length === 0) return null;

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        aria-label={`More options for ${label}`}
        title="More options"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen((o) => !o)}
        className={`shrink-0 rounded-md p-1 text-gray-400 outline-hidden hover:bg-gray-100 hover:text-gray-700 focus-visible:ring-2 focus-visible:ring-brand-500 ${
          open ? 'bg-gray-100 text-gray-700' : ''
        }`}
      >
        <MoreVertical size={16} aria-hidden="true" />
      </button>
      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={menuRef}
            id={menuId}
            role="menu"
            aria-label={`${label} options`}
            style={{
              position: 'fixed',
              top: pos.top,
              left: pos.left,
              width: MENU_WIDTH,
              zIndex: 95,
            }}
            className="animate-popover-in rounded-lg border border-gray-200 bg-white p-1 shadow-lg"
          >
            {actions.map((action) => {
              const Icon = action.icon;
              return (
                <button
                  key={action.label}
                  type="button"
                  role="menuitem"
                  disabled={action.disabled}
                  onClick={() => {
                    setOpen(false);
                    action.onSelect();
                  }}
                  className={`flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-sm font-normal outline-hidden disabled:cursor-not-allowed disabled:opacity-50 ${
                    action.danger
                      ? 'text-red-700 hover:bg-red-50 focus-visible:bg-red-50'
                      : 'text-gray-700 hover:bg-gray-100 focus-visible:bg-gray-100'
                  }`}
                >
                  <Icon size={14} aria-hidden="true" />
                  {action.label}
                </button>
              );
            })}
          </div>,
          document.body
        )}
    </>
  );
}
