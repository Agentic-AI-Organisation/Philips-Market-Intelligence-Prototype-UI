import {
  ArrowDown,
  ArrowUp,
  CircleAlert,
  CircleCheck,
  Clock,
  Columns3,
  Download,
  Ellipsis,
  Loader2,
  Lock,
  MessageSquare,
  Pencil,
  Trash2,
  Users,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

import type { AccountDocument } from '~/api/documents';
import { UserAvatar } from '~/components/UserAvatar';

import { FileBadge } from './FileBadge';
import { KIND_LABEL, displayName, fileKind, formatBytes, formatDate } from './fileKinds';

export type TableVariant = 'account' | 'organization' | 'organization-admin';
export type SortKey = 'name' | 'created_at';
export interface SortState {
  key: SortKey;
  dir: 'asc' | 'desc';
}

interface DocumentsTableProps {
  rows: AccountDocument[];
  variant: TableVariant;
  sort: SortState;
  onSort: (key: SortKey) => void;
  onOpen: (doc: AccountDocument) => void;
  onEdit?: (doc: AccountDocument) => void;
  onDelete?: (doc: AccountDocument) => void;
  onToggleForMe?: (doc: AccountDocument, enabled: boolean) => void;
}

export function DocumentsTable({
  rows,
  variant,
  sort,
  onSort,
  onOpen,
  onEdit,
  onDelete,
  onToggleForMe,
}: DocumentsTableProps) {
  const canManage = (doc: AccountDocument) =>
    variant === 'organization-admin' || (variant === 'account' && doc.is_owner);

  return (
    <div className="overflow-x-auto rounded-xl border border-gray-200">
      <table className="w-full min-w-[860px] text-left text-sm">
        <thead className="bg-gray-50 text-xs font-medium text-gray-500">
          <tr>
            <SortHeader label="Name" sortKey="name" sort={sort} onSort={onSort} className="pl-4" />
            <th className="px-3 py-2.5 font-medium">Status</th>
            {variant === 'account' && <th className="px-3 py-2.5 font-medium">Visibility</th>}
            <th className="px-3 py-2.5 font-medium">Used in</th>
            <th className="px-3 py-2.5 font-medium">
              {variant === 'organization' ? 'Shared by' : 'Uploaded by'}
            </th>
            <SortHeader label="Uploaded" sortKey="created_at" sort={sort} onSort={onSort} />
            {variant === 'organization' && (
              <th className="px-3 py-2.5 font-medium" title="Turn off to stop the assistant using it in your chats">
                Use in my chats
              </th>
            )}
            <th className="w-12 px-3 py-2.5">
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100 bg-white">
          {rows.map((doc) => {
            const muted = variant === 'organization' && !doc.enabled_for_me;
            return (
              <tr key={doc.id} className="group transition-colors hover:bg-gray-50/70">
                <td className="max-w-[340px] py-3 pl-4 pr-3">
                  <div className={`flex items-center gap-3 ${muted ? 'opacity-60' : ''}`}>
                    <FileBadge fileName={doc.file_name} />
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => onOpen(doc)}
                        title={`Download ${doc.file_name}`}
                        className="block max-w-full truncate text-left font-medium text-gray-900 hover:text-brand-700 hover:underline"
                      >
                        {doc.name}
                      </button>
                      {doc.status === 'failed' && doc.status_detail ? (
                        <p className="line-clamp-2 text-xs text-red-600">{doc.status_detail}</p>
                      ) : (
                        <p className="truncate text-xs text-gray-500" title={doc.instructions ?? undefined}>
                          {KIND_LABEL[fileKind(doc.file_name)]} · {formatBytes(doc.size_bytes)}
                          {doc.instructions && (
                            <>
                              {' · '}
                              <span className="italic">{doc.instructions}</span>
                            </>
                          )}
                        </p>
                      )}
                    </div>
                  </div>
                </td>
                <td className="px-3 py-3">
                  <StatusPill doc={doc} />
                </td>
                {variant === 'account' && (
                  <td className="px-3 py-3">
                    <span className="inline-flex items-center gap-1.5 text-gray-600">
                      {doc.visibility === 'private' ? <Lock size={14} /> : <Users size={14} />}
                      {doc.visibility === 'private' ? 'Private' : 'Public'}
                    </span>
                  </td>
                )}
                <td className="px-3 py-3">
                  <FeatureChips doc={doc} muted={muted} />
                </td>
                <td className="px-3 py-3">
                  <span className="flex items-center gap-2 whitespace-nowrap text-gray-700">
                    <UserAvatar name={doc.uploaded_by.name} size="sm" />
                    {doc.is_owner ? 'You' : displayName(doc.uploaded_by.name)}
                  </span>
                </td>
                <td className="whitespace-nowrap px-3 py-3 text-gray-600" title={new Date(doc.created_at).toLocaleString()}>
                  {formatDate(doc.created_at)}
                </td>
                {variant === 'organization' && (
                  <td className="px-3 py-3">
                    <Switch
                      checked={doc.enabled_for_me}
                      onChange={(next) => onToggleForMe?.(doc, next)}
                      label={`Use ${doc.name} in my chats`}
                    />
                  </td>
                )}
                <td className="px-3 py-3 text-right">
                  <RowMenu
                    label={`Actions for ${doc.name}`}
                    items={[
                      {
                        label: 'Download',
                        icon: Download,
                        onClick: () => onOpen(doc),
                      },
                      ...(canManage(doc) && onEdit
                        ? [{ label: 'Edit details', icon: Pencil, onClick: () => onEdit(doc) }]
                        : []),
                      ...(canManage(doc) && onDelete
                        ? [{ label: 'Delete', icon: Trash2, onClick: () => onDelete(doc), danger: true }]
                        : []),
                    ]}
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

// ---------------------------------------------------------------------------
// Cells
// ---------------------------------------------------------------------------

function SortHeader({
  label,
  sortKey,
  sort,
  onSort,
  className = '',
}: {
  label: string;
  sortKey: SortKey;
  sort: SortState;
  onSort: (key: SortKey) => void;
  className?: string;
}) {
  const active = sort.key === sortKey;
  const Arrow = sort.dir === 'asc' ? ArrowUp : ArrowDown;
  return (
    <th className={`px-3 py-2.5 font-medium ${className}`} aria-sort={active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
      <button
        type="button"
        onClick={() => onSort(sortKey)}
        className={`inline-flex items-center gap-1 hover:text-gray-900 ${active ? 'text-gray-900' : ''}`}
      >
        {label}
        <Arrow size={12} className={active ? 'opacity-100' : 'opacity-0 group-hover:opacity-40'} />
      </button>
    </th>
  );
}

export function StatusPill({ doc }: { doc: Pick<AccountDocument, 'status' | 'status_detail'> }) {
  if (doc.status === 'processing') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-700 ring-1 ring-inset ring-amber-600/20">
        <Loader2 size={12} className="animate-spin" />
        Processing
      </span>
    );
  }
  if (doc.status === 'failed') {
    return (
      <span
        title={doc.status_detail ?? undefined}
        className="inline-flex items-center gap-1.5 rounded-full bg-red-50 px-2 py-0.5 text-xs font-medium text-red-700 ring-1 ring-inset ring-red-600/20"
      >
        <CircleAlert size={12} />
        Failed
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700 ring-1 ring-inset ring-emerald-600/20">
      <CircleCheck size={12} />
      Ready
    </span>
  );
}

function FeatureChips({ doc, muted }: { doc: AccountDocument; muted: boolean }) {
  if (doc.use_in.length === 0) {
    return <span className="text-xs text-gray-400">Not used by AI</span>;
  }
  return (
    <div className={`flex flex-wrap gap-1.5 ${muted ? 'opacity-50' : ''}`}>
      {doc.use_in.includes('chat') && (
        <Chip icon={MessageSquare} className="bg-brand-50 text-brand-700 ring-brand-600/15">
          Chat
        </Chip>
      )}
      {doc.use_in.includes('smart_columns') && (
        <Chip
          icon={doc.smart_columns_pending ? Clock : Columns3}
          className="bg-sky-50 text-sky-700 ring-sky-600/15"
          title={
            doc.smart_columns_pending
              ? `${columnsLabel(doc)} start using it at their next refresh`
              : `Used by ${columnsLabel(doc).toLowerCase()}`
          }
        >
          {columnsLabel(doc)}
          {doc.smart_columns_pending && <span className="font-normal text-sky-600/80">· next refresh</span>}
        </Chip>
      )}
    </div>
  );
}

/** Organization documents feed standard columns; account documents feed custom columns. */
function columnsLabel(doc: AccountDocument): string {
  return doc.scope === 'organization' ? 'Standard columns' : 'Custom columns';
}

function Chip({
  icon: Icon,
  className,
  title,
  children,
}: {
  icon: LucideIcon;
  className: string;
  title?: string;
  children: ReactNode;
}) {
  return (
    <span
      title={title}
      className={`inline-flex items-center gap-1 whitespace-nowrap rounded-md px-1.5 py-0.5 text-xs font-medium ring-1 ring-inset ${className}`}
    >
      <Icon size={12} />
      {children}
    </span>
  );
}

export function Switch({
  checked,
  onChange,
  label,
  disabled,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-1 disabled:opacity-50 ${
        checked ? 'bg-brand-600' : 'bg-gray-300'
      }`}
    >
      <span
        className={`inline-block h-4 w-4 rounded-full bg-white shadow-sm transition-transform ${
          checked ? 'translate-x-[18px]' : 'translate-x-0.5'
        }`}
      />
    </button>
  );
}

// ---------------------------------------------------------------------------
// Row menu (portalled so the table's horizontal scroll never clips it)
// ---------------------------------------------------------------------------

interface MenuItem {
  label: string;
  icon: LucideIcon;
  onClick: () => void;
  danger?: boolean;
}

function RowMenu({ label, items }: { label: string; items: MenuItem[] }) {
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!anchor) return;
    const close = () => setAnchor(null);
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (menuRef.current?.contains(target) || buttonRef.current?.contains(target)) return;
      close();
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKey);
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
    };
  }, [anchor]);

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={Boolean(anchor)}
        onClick={() =>
          setAnchor((a) => (a ? null : (buttonRef.current?.getBoundingClientRect() ?? null)))
        }
        className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-700"
      >
        <Ellipsis size={16} />
      </button>
      {anchor &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            style={{ top: anchor.bottom + 4, left: Math.max(8, anchor.right - 176) }}
            className="fixed z-[700] w-44 rounded-xl border border-gray-200 bg-white p-1 shadow-lg"
          >
            {items.map((item) => (
              <button
                key={item.label}
                type="button"
                role="menuitem"
                onClick={() => {
                  setAnchor(null);
                  item.onClick();
                }}
                className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm ${
                  item.danger ? 'text-red-600 hover:bg-red-50' : 'text-gray-700 hover:bg-gray-50'
                }`}
              >
                <item.icon size={15} />
                {item.label}
              </button>
            ))}
          </div>,
          document.body
        )}
    </>
  );
}
