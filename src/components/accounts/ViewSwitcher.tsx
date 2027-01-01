import {
  Bookmark,
  ChevronDown,
  LayoutGrid,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { MAX_ACCOUNT_VIEWS, type AccountViewSummary } from '~/api/accountViews';

const MENU_WIDTH = 260;

/**
 * One dropdown for the Accounts page views. The trigger shows the active
 * view ("All accounts" or a saved view's name); the menu lists "All
 * accounts" first, then every saved view — each with a default-view
 * bookmark (click to make it open by default, click again to clear), Rename and
 * Delete — and a "New view" action at the bottom (disabled, with a
 * tooltip, once MAX_ACCOUNT_VIEWS is reached). The active view is shown by
 * colour only (light blue row, blue text).
 */
export function ViewSwitcher({
  views,
  activeViewId,
  defaultViewId,
  onSelect,
  onCreate,
  onRename,
  onDelete,
  onToggleDefault,
  disabled = false,
}: {
  views: AccountViewSummary[];
  activeViewId: string | null;
  /** Which saved view opens by default when the app is opened — null means
   * "All accounts" (the permanent fallback, never itself markable). */
  defaultViewId: string | null;
  onSelect: (viewId: string | null) => void;
  onCreate: () => void;
  onRename: (view: AccountViewSummary) => void;
  onDelete: (view: AccountViewSummary) => void;
  onToggleDefault: (view: AccountViewSummary) => void;
  /** E.g. while the accounts load: the trigger can't be opened. */
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState({ top: 0, left: 0 });
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuId = useId();

  const atLimit = views.length >= MAX_ACCOUNT_VIEWS;
  const activeView = views.find((v) => v.view_id === activeViewId) ?? null;
  const triggerLabel = activeView?.name ?? 'All accounts';

  useLayoutEffect(() => {
    if (!open || !triggerRef.current) return;
    const r = triggerRef.current.getBoundingClientRect();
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
      if (
        !menuRef.current?.contains(target) &&
        !triggerRef.current?.contains(target)
      ) {
        close();
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        close();
        triggerRef.current?.focus();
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

  // Became unavailable (accounts started loading): close the menu.
  useEffect(() => {
    if (disabled) setOpen(false);
  }, [disabled]);

  /** Runs a menu action and closes the menu first. */
  const act = (fn: () => void) => () => {
    setOpen(false);
    fn();
  };

  return (
    <div className="flex items-center">
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={`View: ${triggerLabel}`}
        onClick={() => setOpen((o) => !o)}
        disabled={disabled}
        title={disabled ? 'Loading accounts…' : undefined}
        className={`flex h-7 max-w-64 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium outline-hidden transition-colors focus-visible:ring-2 focus-visible:ring-brand-500 disabled:cursor-not-allowed disabled:opacity-60 ${
          activeView
            ? 'border-brand-300 bg-brand-50 text-brand-800'
            : 'border-gray-300 bg-white text-gray-700 hover:bg-gray-50'
        }`}
      >
        <LayoutGrid size={14} aria-hidden="true" className="shrink-0" />
        <span className="truncate" title={triggerLabel}>
          {triggerLabel}
        </span>
        <ChevronDown size={14} aria-hidden="true" className="shrink-0" />
      </button>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={menuRef}
            id={menuId}
            role="menu"
            aria-label="Accounts page views"
            style={{
              position: 'fixed',
              top: pos.top,
              left: pos.left,
              width: MENU_WIDTH,
              zIndex: 95,
            }}
            className="animate-popover-in rounded-lg border border-gray-200 bg-white p-1 shadow-lg"
          >
            <button
              type="button"
              role="menuitemradio"
              aria-checked={activeViewId === null}
              onClick={act(() => onSelect(null))}
              className={`flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-sm outline-hidden focus-visible:ring-2 focus-visible:ring-brand-500 ${
                activeViewId === null
                  ? 'bg-brand-50 font-medium text-brand-800'
                  : 'text-gray-700 hover:bg-gray-50'
              }`}
            >
              <LayoutGrid size={14} aria-hidden="true" className="shrink-0" />
              <span className="flex-1">All accounts</span>
            </button>

            {views.length > 0 && (
              <>
                <div className="my-1 border-t border-gray-100" />
                <p className="px-2.5 pt-1 pb-0.5 text-[11px] font-semibold tracking-wide text-gray-400 uppercase">
                  Saved views
                </p>
                <div className="max-h-72 overflow-y-auto">
                  {views.map((view) => (
                    <ViewRow
                      key={view.view_id}
                      view={view}
                      active={activeViewId === view.view_id}
                      isDefault={defaultViewId === view.view_id}
                      onSelect={act(() => onSelect(view.view_id))}
                      onRename={act(() => onRename(view))}
                      onDelete={act(() => onDelete(view))}
                      onToggleDefault={() => onToggleDefault(view)}
                    />
                  ))}
                </div>
              </>
            )}

            <div className="my-1 border-t border-gray-100" />
            <button
              type="button"
              role="menuitem"
              aria-label="New view"
              disabled={atLimit}
              title={
                atLimit
                  ? `You've reached the ${MAX_ACCOUNT_VIEWS}-view limit`
                  : 'New view'
              }
              onClick={act(onCreate)}
              className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-sm text-brand-700 outline-hidden hover:bg-gray-50 focus-visible:bg-gray-50 disabled:cursor-not-allowed disabled:text-gray-400 disabled:hover:bg-transparent"
            >
              <Plus size={14} aria-hidden="true" />
              New view
            </button>
          </div>,
          document.body
        )}
    </div>
  );
}

/**
 * One saved view in the dropdown: clicking its name switches to it. The
 * bookmark toggles whether it opens by default (stays open so the change is
 * visible); the pencil and bin rename or delete it.
 */
function ViewRow({
  view,
  active,
  isDefault,
  onSelect,
  onRename,
  onDelete,
  onToggleDefault,
}: {
  view: AccountViewSummary;
  active: boolean;
  isDefault: boolean;
  onSelect: () => void;
  onRename: () => void;
  onDelete: () => void;
  onToggleDefault: () => void;
}) {
  return (
    <div
      className={`group flex items-center gap-1 rounded-md pr-1 ${
        active ? 'bg-brand-50' : 'hover:bg-gray-50'
      }`}
    >
      <button
        type="button"
        aria-pressed={isDefault}
        aria-label={
          isDefault
            ? `${view.name} opens by default — click to clear`
            : `Set ${view.name} as your default view`
        }
        title={
          isDefault
            ? 'Opens by default when you start the app'
            : 'Set as default view'
        }
        onClick={onToggleDefault}
        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md outline-hidden hover:bg-white focus-visible:ring-2 focus-visible:ring-brand-500 ${
          isDefault ? 'text-brand-600' : 'text-gray-400 hover:text-gray-600'
        }`}
      >
        {/* Filled when it's the default view, outlined otherwise. */}
        <Bookmark
          size={14}
          aria-hidden="true"
          fill={isDefault ? 'currentColor' : 'none'}
        />
      </button>
      <button
        type="button"
        role="menuitemradio"
        aria-checked={active}
        onClick={onSelect}
        className={`flex min-w-0 flex-1 items-center gap-2 py-1.5 text-left text-sm outline-hidden focus-visible:underline ${
          active ? 'font-medium text-brand-800' : 'text-gray-700'
        }`}
      >
        <span className="truncate" title={view.name}>
          {view.name}
        </span>
      </button>
      <button
        type="button"
        role="menuitem"
        aria-label={`Rename ${view.name}`}
        title="Rename"
        onClick={onRename}
        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-gray-400 outline-hidden hover:bg-white hover:text-gray-700 focus-visible:ring-2 focus-visible:ring-brand-500"
      >
        <Pencil size={13} aria-hidden="true" />
      </button>
      <button
        type="button"
        role="menuitem"
        aria-label={`Delete ${view.name}`}
        title="Delete"
        onClick={onDelete}
        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-gray-400 outline-hidden hover:bg-red-50 hover:text-red-600 focus-visible:ring-2 focus-visible:ring-brand-500"
      >
        <Trash2 size={13} aria-hidden="true" />
      </button>
    </div>
  );
}
