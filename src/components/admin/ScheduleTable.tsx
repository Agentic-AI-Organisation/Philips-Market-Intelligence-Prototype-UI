import { CalendarX2, Info, MoreHorizontal, Pencil } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

import type { ClientSummary, ResearchGroup } from '~/api/client';
import type { ScheduleConfig, StatusFilter } from '~/api/scheduling';
import { LoadingIndicator } from '~/components/LoadingIndicator';

import { Cadence, DispatchBadge, ZonedTime } from './ScheduleBits';
import { areaLabel } from './areaLabel';

interface ScheduleTableProps {
  rows: ScheduleConfig[];
  isLoading: boolean;
  error: string | null;
  accountsById: Map<string, ClientSummary>;
  areasById: Map<string, ResearchGroup>;
  pendingIds: Set<number>;
  onToggle: (row: ScheduleConfig, enabled: boolean) => void;
  onEdit: (row: ScheduleConfig) => void;
  onDetails: (row: ScheduleConfig) => void;
  emptyAction: ReactNode;
  statusFilter: StatusFilter;
}

export function ScheduleTable({
  rows,
  isLoading,
  error,
  accountsById,
  areasById,
  pendingIds,
  onToggle,
  onEdit,
  onDetails,
  emptyAction,
  statusFilter,
}: ScheduleTableProps) {
  if (error && rows.length === 0) {
    return (
      <p role="alert" className="px-6 py-12 text-center text-sm text-red-700">
        Couldn&apos;t load schedules. {error}
      </p>
    );
  }

  if (!isLoading && rows.length === 0) {
    return (
      <div className="flex flex-col items-center gap-3 px-6 py-14 text-center">
        <span className="flex h-10 w-10 items-center justify-center rounded-full bg-gray-100 text-gray-500">
          <CalendarX2 size={20} aria-hidden="true" />
        </span>
        <div className="flex flex-col gap-1">
          <p className="text-sm font-medium text-gray-900">
            {statusFilter === 'paused'
              ? 'No paused schedules'
              : 'No schedules match these filters'}
          </p>
        </div>
        {emptyAction}
      </div>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[880px] text-left">
        <thead>
          <tr className="border-b border-gray-100 bg-gray-50 text-sm font-semibold text-gray-700">
            <th className="w-44 px-5 py-2.5">Account</th>
            <th className="px-4 py-2.5">Research area</th>
            <th className="px-4 py-2.5">Cadence</th>
            <th className="px-4 py-2.5">Next run</th>
            <th className="px-4 py-2.5">Last run</th>
            <th className="px-4 py-2.5">Status</th>
            <th className="w-12 px-4 py-2.5">
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody className="rise-in-stagger divide-y divide-gray-100">
          {isLoading
            ? [
                <tr key="loading">
                  <td colSpan={7} className="px-5 pt-4 pb-1">
                    <LoadingIndicator label="Loading schedules…" />
                  </td>
                </tr>,
                ...Array.from({ length: 5 }).map((_, i) => (
                  <tr key={i}>
                    {Array.from({ length: 7 }).map((__, j) => (
                      <td key={j} className="px-4 py-4 first:pl-5">
                        <div className="h-4 w-full max-w-32 animate-pulse rounded bg-gray-100" />
                      </td>
                    ))}
                  </tr>
                )),
              ]
            : rows.map((row) => {
                const account = accountsById.get(row.account_id);
                const area = areasById.get(row.research_group_id);
                const pending = pendingIds.has(row.id);
                const accountName = account?.hospital_name ?? row.account_id;
                return (
                  <tr key={row.id} className="hover:bg-gray-50">
                    <td className="w-44 max-w-44 px-5 py-3">
                      <button
                        type="button"
                        onClick={() => onDetails(row)}
                        className="flex w-full flex-col gap-0.5 text-left break-words outline-hidden hover:underline focus-visible:ring-2 focus-visible:ring-brand-500"
                      >
                        <span className="w-full truncate text-sm font-medium text-gray-800">
                          {accountName}
                        </span>
                        <span className="text-xs break-all text-gray-500">
                          {row.account_id}
                        </span>
                      </button>
                    </td>
                    <td className="px-4 py-3">
                      <span className="inline-flex rounded-md bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-700">
                        {areaLabel(area?.name, row.research_group_id)}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <Cadence row={row} />
                    </td>
                    <td className="px-4 py-3">
                      {row.is_enabled ? (
                        <ZonedTime
                          iso={row.next_run_at}
                          timeZone={row.timezone}
                        />
                      ) : (
                        <span className="text-sm text-gray-400">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {row.last_triggered_at ? (
                        <span className="flex flex-col items-start gap-1">
                          <ZonedTime
                            iso={row.last_triggered_at}
                            timeZone={row.timezone}
                          />
                          <DispatchBadge status={row.last_run_status} />
                        </span>
                      ) : (
                        <span className="text-xs text-gray-500">Never run</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <label className="flex cursor-pointer items-center gap-2">
                        <Switch
                          checked={row.is_enabled}
                          disabled={pending}
                          onChange={(checked) => onToggle(row, checked)}
                          label={`${row.is_enabled ? 'Pause' : 'Resume'} schedule for ${accountName}`}
                        />
                        <span className="text-xs text-gray-500">
                          {pending
                            ? 'Saving…'
                            : row.is_enabled
                              ? 'Enabled'
                              : 'Paused'}
                        </span>
                      </label>
                    </td>
                    <td className="px-4 py-3">
                      <RowMenu
                        label={`Actions for ${accountName}`}
                        onEdit={() => onEdit(row)}
                        onDetails={() => onDetails(row)}
                      />
                    </td>
                  </tr>
                );
              })}
        </tbody>
      </table>
    </div>
  );
}

function Switch({
  checked,
  disabled,
  onChange,
  label,
}: {
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors disabled:opacity-50 ${
        checked ? 'bg-brand-600' : 'bg-gray-200'
      }`}
    >
      <span
        className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
          checked ? 'translate-x-6' : 'translate-x-1'
        }`}
      />
    </button>
  );
}

function RowMenu({
  label,
  onEdit,
  onDetails,
}: {
  label: string;
  onEdit: () => void;
  onDetails: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{
    top?: number;
    bottom?: number;
    right: number;
  } | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (
        menuRef.current?.contains(target) ||
        listRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };
    // Viewport-positioned — any outside scroll or resize closes it.
    // Scrolls inside the menu itself must not close it.
    const onScroll = (e: Event) => {
      if (listRef.current?.contains(e.target as Node)) return;
      setOpen(false);
    };
    const onResize = () => setOpen(false);
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', onResize);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onResize);
    };
  }, [open]);

  useEffect(() => {
    if (!open) {
      setPos(null);
      return;
    }
    // Portalled to the body so the menu floats over the table instead of
    // stretching its cell and forcing a scrollbar. Flips upward near the
    // viewport bottom.
    const rect = triggerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const flip =
      rect.bottom + 120 > window.innerHeight &&
      rect.top > window.innerHeight / 2;
    setPos(
      flip
        ? {
            bottom: window.innerHeight - rect.top + 4,
            right: window.innerWidth - rect.right,
          }
        : { top: rect.bottom + 4, right: window.innerWidth - rect.right }
    );
  }, [open]);

  return (
    <div ref={menuRef} className="flex justify-end">
      <button
        type="button"
        ref={triggerRef}
        aria-label={label}
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="rounded-lg p-1.5 text-gray-500 hover:bg-gray-100 hover:text-gray-700"
      >
        <MoreHorizontal size={16} />
      </button>
      {open &&
        pos &&
        createPortal(
          <div
            ref={listRef}
            style={{
              position: 'fixed',
              top: pos.top,
              bottom: pos.bottom,
              right: Math.max(pos.right, 8),
              width: 144,
              zIndex: 650,
            }}
            className="origin-top-right animate-popover-in overflow-hidden rounded-lg border border-gray-200 bg-white py-1 shadow-lg"
          >
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onEdit();
              }}
              className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-gray-700 hover:bg-gray-50"
            >
              <Pencil size={14} /> Edit
            </button>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onDetails();
              }}
              className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-gray-700 hover:bg-gray-50"
            >
              <Info size={14} /> Details
            </button>
          </div>,
          document.body
        )}
    </div>
  );
}
