import { ArrowDownAZ, ChevronDown } from 'lucide-react';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { type AccountSort } from '~/api/client';

const MENU_WIDTH = 200;

const ITEMS: { value: AccountSort | null; label: string }[] = [
  { value: null, label: 'Default' },
  { value: 'name_asc', label: 'Name (A-Z)' },
  { value: 'name_desc', label: 'Name (Z-A)' },
];

/**
 * "Sort ▾" button — opens a dropdown with the account table's sort order:
 * the long-standing default (most-recently-added first) or alphabetical
 * either direction. Server-side (see GET /accounts' sort query param), so
 * it's correct across every page, not just the one currently loaded.
 */
export function SortMenu({
  value,
  onChange,
}: {
  value: AccountSort | null;
  onChange: (value: AccountSort | null) => void;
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
      left: Math.max(8, Math.min(r.left, viewportW - MENU_WIDTH - 8)),
    });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (!menuRef.current?.contains(target) && !buttonRef.current?.contains(target)) {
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
        <ArrowDownAZ size={14} aria-hidden="true" />
        Sort
        <ChevronDown size={14} aria-hidden="true" />
      </button>
      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={menuRef}
            id={menuId}
            role="menu"
            aria-label="Sort accounts"
            style={{ position: 'fixed', top: pos.top, left: pos.left, width: MENU_WIDTH, zIndex: 95 }}
            className="animate-popover-in rounded-lg border border-gray-200 bg-white p-1 shadow-lg"
          >
            {ITEMS.map((item) => (
              <button
                key={item.label}
                type="button"
                role="menuitemradio"
                aria-checked={value === item.value}
                onClick={() => {
                  setOpen(false);
                  onChange(item.value);
                }}
                className={`flex w-full items-center rounded-md px-2.5 py-1.5 text-left text-sm font-normal outline-hidden hover:bg-gray-100 focus-visible:bg-gray-100 ${
                  value === item.value ? 'text-brand-700' : 'text-gray-700'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>,
          document.body
        )}
    </>
  );
}
