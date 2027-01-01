import { ChevronDown, Filter } from 'lucide-react';
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { type AccountSource } from '~/api/myAccounts';

const MENU_WIDTH = 220;

const LABELS: Record<AccountSource, string> = {
  territory: 'My territory',
  all: 'Salesforce accounts',
  additional: 'Custom accounts',
};

/**
 * "All Sources ▾" button — the Accounts table's source filter, narrowing
 * the visible rows to just one of the colored-dot buckets (territory/all/
 * custom) instead of every account. Server-side (see GET /accounts' source
 * query param), so it's correct across every page and the total count.
 * Admins never get a "My territory" option — same rule as
 * AddAccountsDialog.tsx's picker tabs, since territory has no meaning for
 * them.
 */
export function AllSourcesFilter({
  value,
  isAdmin,
  onChange,
}: {
  value: AccountSource | null;
  isAdmin: boolean | null;
  onChange: (value: AccountSource | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState({ top: 0, left: 0 });
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuId = useId();

  const sources = useMemo(
    () => (['territory', 'all', 'additional'] as AccountSource[]).filter(
      (s) => s !== 'territory' || !isAdmin
    ),
    [isAdmin]
  );
  const label = value ? LABELS[value] : 'All Sources';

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
        className="flex h-8 max-w-48 items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-2.5 text-xs font-medium text-gray-700 outline-hidden hover:bg-gray-50 focus-visible:ring-2 focus-visible:ring-brand-500"
      >
        <Filter size={14} aria-hidden="true" className="shrink-0" />
        <span className="min-w-0 truncate">{label}</span>
        <ChevronDown size={14} aria-hidden="true" className="shrink-0" />
      </button>
      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={menuRef}
            id={menuId}
            role="menu"
            aria-label="Filter accounts by source"
            // 750, not the usual 95 — this dropdown is also used inside
            // ManageViewAccountsDialog, whose modal overlay/panel sits at
            // z-[700]; at 95 it rendered behind the dialog, so a click
            // meant to pick a source actually hit the backdrop and closed
            // the dialog instead.
            style={{
              position: 'fixed', top: pos.top, left: pos.left, width: MENU_WIDTH, zIndex: 750,
            }}
            className="animate-popover-in rounded-lg border border-gray-200 bg-white p-1 shadow-lg"
          >
            <button
              type="button"
              role="menuitemradio"
              aria-checked={value === null}
              onClick={() => {
                setOpen(false);
                onChange(null);
              }}
              className={`flex w-full items-center rounded-md px-2.5 py-1.5 text-left text-sm font-normal outline-hidden hover:bg-gray-100 focus-visible:bg-gray-100 ${
                value === null ? 'text-brand-700' : 'text-gray-700'
              }`}
            >
              All Sources
            </button>
            <div className="my-1 border-t border-gray-100" />
            {sources.map((source) => (
              <button
                key={source}
                type="button"
                role="menuitemradio"
                aria-checked={value === source}
                onClick={() => {
                  setOpen(false);
                  onChange(source);
                }}
                className={`flex w-full items-center rounded-md px-2.5 py-1.5 text-left text-sm font-normal outline-hidden hover:bg-gray-100 focus-visible:bg-gray-100 ${
                  value === source ? 'text-brand-700' : 'text-gray-700'
                }`}
              >
                {LABELS[source]}
              </button>
            ))}
          </div>,
          document.body
        )}
    </>
  );
}
