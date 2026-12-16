import {
  Building2,
  CircleAlert,
  CircleCheck,
  Columns3,
  Download,
  Ellipsis,
  Info,
  Loader2,
  Lock,
  MessageSquare,
  Pencil,
  Trash2,
  Upload,
  Users,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

import {
  canManageDocument,
  formatBytes,
  uploaderLabel,
  type Document,
} from '~/api/documents';
import { UserAvatar } from '~/components/UserAvatar';
import {
  SortHeader,
  type SortState as SharedSortState,
} from '~/components/listControls/ListControls';
import { getAvatarColorClass, getInitials } from '~/utils/avatar';

import { FileBadge } from './FileBadge';
import { KIND_LABEL, fileKind, formatDocumentDate } from './fileKinds';

/**
 * account: an account's documents (with Visibility). organization /
 * organization-admin: organization documents ("Shared by" / "Uploaded by").
 * The "Use in my chats" column shows whenever `onToggleForMe` is given.
 */
export type TableVariant = 'account' | 'organization' | 'organization-admin';
export type SortKey = 'name' | 'created_at';
export type SortState = SharedSortState<SortKey>;

interface DocumentsTableProps {
  rows: Document[];
  variant: TableVariant;
  isAdmin: boolean | null;
  sort: SortState;
  onSort: (key: SortKey) => void;
  /** Ids with a request in flight (download / switch). */
  busyIds: ReadonlySet<string>;
  onDownload: (doc: Document) => void;
  onEdit: (doc: Document) => void;
  onDelete: (doc: Document) => void;
  /** Organization documents: this user's "Use in my chats" switch. */
  onToggleForMe?: (doc: Document, enabled: boolean) => void;
}

export function DocumentsTable({
  rows,
  variant,
  isAdmin,
  sort,
  onSort,
  busyIds,
  onDownload,
  onEdit,
  onDelete,
  onToggleForMe,
}: DocumentsTableProps) {
  const showSwitch = variant !== 'account' && Boolean(onToggleForMe);
  return (
    <div className="overflow-x-auto rounded-xl border border-gray-200">
      <table className="w-full min-w-[860px] text-left text-sm">
        <thead className="bg-gray-50 text-xs font-medium text-gray-500">
          <tr>
            <SortHeader
              label="Name"
              sortKey="name"
              sort={sort}
              onSort={onSort}
              className="pl-4"
            />
            <th scope="col" className="px-3 py-2.5 font-medium">
              Status
            </th>
            {variant === 'account' && (
              <th scope="col" className="px-3 py-2.5 font-medium">
                Visibility
              </th>
            )}
            <th scope="col" className="px-3 py-2.5 font-medium">
              Used in
            </th>
            <th scope="col" className="px-3 py-2.5 font-medium">
              {variant === 'organization' ? 'Shared by' : 'Uploaded by'}
            </th>
            <SortHeader
              label="Uploaded"
              sortKey="created_at"
              sort={sort}
              onSort={onSort}
            />
            {showSwitch && (
              <th
                scope="col"
                className="px-3 py-2.5 font-medium"
                title="Turn off to stop the assistant using it in your chats"
              >
                Use in my chats
              </th>
            )}
            <th scope="col" className="w-12 px-3 py-2.5">
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100 bg-white">
          {rows.map((doc) => {
            const muted = showSwitch && !doc.enabled_for_me;
            const busy = busyIds.has(doc.id);
            const canManage = canManageDocument(doc, isAdmin);
            return (
              <tr
                key={doc.id}
                data-testid={`document-${doc.id}`}
                className="transition-colors hover:bg-gray-50/70"
              >
                <td className="max-w-[340px] py-3 pr-3 pl-4">
                  <div
                    className={`flex items-center gap-3 ${muted ? 'opacity-60' : ''}`}
                  >
                    <FileBadge fileName={doc.file_name} />
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => onDownload(doc)}
                        title={`Download ${doc.file_name}`}
                        className="block max-w-full truncate text-left font-medium text-gray-900 hover:text-brand-700 hover:underline"
                      >
                        {doc.name}
                      </button>
                      {doc.status === 'failed' && doc.status_detail ? (
                        <p className="line-clamp-2 text-xs text-red-600">
                          {doc.status_detail}
                        </p>
                      ) : (
                        <p
                          className="truncate text-xs text-gray-500"
                          title={doc.instructions ?? undefined}
                        >
                          {KIND_LABEL[fileKind(doc.file_name)]} ·{' '}
                          {formatBytes(doc.size_bytes)}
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
                    <VisibilityLabel doc={doc} />
                  </td>
                )}
                <td className="px-3 py-3">
                  <FeatureChips doc={doc} muted={muted} />
                </td>
                <td className="px-3 py-3">
                  <span className="flex items-center gap-2 whitespace-nowrap text-gray-700">
                    {doc.is_owner ? (
                      <UserAvatar size="sm" />
                    ) : (
                      <PersonAvatar
                        name={doc.uploaded_by.name ?? doc.uploaded_by.user_id}
                      />
                    )}
                    {uploaderLabel(doc)}
                  </span>
                </td>
                <td
                  className="whitespace-nowrap px-3 py-3 text-gray-600"
                  title={new Date(doc.created_at).toLocaleString()}
                >
                  <time dateTime={doc.created_at}>
                    {formatDocumentDate(doc.created_at)}
                  </time>
                </td>
                {showSwitch && (
                  <td className="px-3 py-3">
                    <Switch
                      checked={doc.enabled_for_me}
                      disabled={busy || !onToggleForMe}
                      onChange={(next) => onToggleForMe?.(doc, next)}
                      label={`Use ${doc.name} in my chats`}
                    />
                  </td>
                )}
                <td className="px-3 py-3 text-right">
                  <RowMenu
                    label={`Actions for ${doc.name}`}
                    busy={busy}
                    items={[
                      {
                        label: 'Download',
                        icon: Download,
                        onClick: () => onDownload(doc),
                      },
                      ...(canManage
                        ? [
                            {
                              label: 'Edit details',
                              icon: Pencil,
                              onClick: () => onEdit(doc),
                            },
                            {
                              label: 'Delete',
                              icon: Trash2,
                              onClick: () => onDelete(doc),
                              danger: true,
                            },
                          ]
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

// ---- Cells ---------------------------------------------------------------

/** Private / Public, or Organization for documents admins shared with all. */
function VisibilityLabel({ doc }: { doc: Document }) {
  const [Icon, label] =
    doc.scope === 'organization'
      ? [Building2, 'Organization']
      : doc.visibility === 'private'
        ? [Lock, 'Private']
        : [Users, 'Public'];
  return (
    <span
      className={`inline-flex items-center gap-1.5 ${
        doc.scope === 'organization' ? 'text-brand-700' : 'text-gray-600'
      }`}
      title={
        doc.scope === 'organization'
          ? 'Shared by an administrator with every account'
          : undefined
      }
    >
      <Icon size={14} aria-hidden="true" />
      {label}
    </span>
  );
}

/** One pill per server status; the label is the server's own keyword. */
const STATUS_STYLE: Record<
  Document['status'],
  { icon: LucideIcon; className: string; spin?: boolean }
> = {
  uploaded: {
    icon: Upload,
    className: 'bg-info-50 text-info-700 ring-info-600/20',
  },
  processing: {
    icon: Loader2,
    className: 'bg-amber-50 text-amber-700 ring-amber-600/20',
    spin: true,
  },
  ready: {
    icon: CircleCheck,
    className: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20',
  },
  failed: {
    icon: CircleAlert,
    className: 'bg-red-50 text-red-700 ring-red-600/20',
  },
};

/** "uploaded" → "Uploaded". */
function statusLabel(status: string): string {
  return status ? status.charAt(0).toUpperCase() + status.slice(1) : '';
}

export function StatusPill({
  doc,
}: {
  doc: Pick<Document, 'status' | 'status_detail'>;
}) {
  // A status the UI doesn't know yet still shows, in neutral grey.
  const style = STATUS_STYLE[doc.status] ?? {
    icon: Info,
    className: 'bg-gray-100 text-gray-700 ring-gray-600/20',
  };
  const Icon = style.icon;
  return (
    <span
      title={
        doc.status === 'failed' ? (doc.status_detail ?? undefined) : undefined
      }
      className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${style.className}`}
    >
      <Icon
        size={12}
        className={style.spin ? 'animate-spin' : undefined}
        aria-hidden="true"
      />
      {statusLabel(doc.status)}
    </span>
  );
}

function FeatureChips({ doc, muted }: { doc: Document; muted: boolean }) {
  if (doc.use_in.length === 0) {
    return <span className="text-xs text-gray-500">Not used by AI</span>;
  }
  const columns =
    doc.scope === 'organization' ? 'Standard columns' : 'Custom columns';
  return (
    <div className={`flex flex-wrap gap-1.5 ${muted ? 'opacity-50' : ''}`}>
      {doc.use_in.includes('chat') && (
        <Chip
          icon={MessageSquare}
          className="bg-brand-50 text-brand-700 ring-brand-600/15"
        >
          Chat
        </Chip>
      )}
      {doc.use_in.includes('smart_columns') && (
        <Chip
          icon={Columns3}
          className="bg-info-50 text-info-700 ring-info-600/15"
          title={`Used by ${columns.toLowerCase()}`}
        >
          {columns}
        </Chip>
      )}
    </div>
  );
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
      <Icon size={12} aria-hidden="true" />
      {children}
    </span>
  );
}

/**
 * Initials for another person. (UserAvatar shows the signed-in user's photo
 * whatever name it's given, so it's only used for the user's own rows.)
 */
function PersonAvatar({ name }: { name: string }) {
  return (
    <span
      aria-hidden="true"
      className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[10px] font-medium text-white ${getAvatarColorClass(name)}`}
    >
      {getInitials(name)}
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
        className={`inline-block h-4 w-4 rounded-full bg-white shadow transition-transform ${
          checked ? 'translate-x-[18px]' : 'translate-x-0.5'
        }`}
      />
    </button>
  );
}

// ---- Row menu (portalled so the table's horizontal scroll never clips it) -

interface MenuItem {
  label: string;
  icon: LucideIcon;
  onClick: () => void;
  danger?: boolean;
}

function RowMenu({
  label,
  items,
  busy,
}: {
  label: string;
  items: MenuItem[];
  busy: boolean;
}) {
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!anchor) return;
    const close = () => setAnchor(null);
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (
        menuRef.current?.contains(target) ||
        buttonRef.current?.contains(target)
      )
        return;
      close();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        close();
        buttonRef.current?.focus();
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKey);
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    // Move focus into the menu for keyboard users.
    menuRef.current
      ?.querySelector<HTMLButtonElement>('[role="menuitem"]')
      ?.focus();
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
        disabled={busy}
        onClick={() =>
          setAnchor((a) =>
            a ? null : (buttonRef.current?.getBoundingClientRect() ?? null)
          )
        }
        className="rounded-lg p-1.5 text-gray-500 hover:bg-gray-100 hover:text-gray-700 disabled:opacity-50"
      >
        {busy ? (
          <Loader2 size={16} className="animate-spin" aria-hidden="true" />
        ) : (
          <Ellipsis size={16} aria-hidden="true" />
        )}
      </button>
      {anchor &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            aria-label={label}
            style={{
              top: anchor.bottom + 4,
              left: Math.max(8, anchor.right - 176),
            }}
            className="fixed z-[700] w-44 origin-top-right animate-popover-in rounded-xl border border-gray-200 bg-white p-1 shadow-lg"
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
                className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm outline-hidden focus-visible:bg-gray-50 ${
                  item.danger
                    ? 'text-red-600 hover:bg-red-50'
                    : 'text-gray-700 hover:bg-gray-50'
                }`}
              >
                <item.icon size={15} aria-hidden="true" />
                {item.label}
              </button>
            ))}
          </div>,
          document.body
        )}
    </>
  );
}
