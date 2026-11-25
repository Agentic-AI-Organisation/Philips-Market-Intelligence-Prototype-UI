import {
  ArrowLeft,
  ArrowRight,
  Building2,
  Columns3,
  Expand,
  EyeOff,
  FileText,
  GripVertical,
  Pencil,
  Search,
  Trash2,
  UserRound,
  Users,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from '~/prototype/router';

import { api, ApiError, type ClientSummary } from '~/api/client';
import { personalSignalsApi, type PersonalSignal } from '~/api/personalSignals';
import { personalSignalsFromRows } from '~/api/personalSignalsMapping';
import {
  columnOrderByTitle,
  columnOrderUpdates,
  groupSignals,
  moveColumn as moveColumnInOrder,
  signalColumns,
  signalText,
  signalTypeLabel,
  signalColumnsApi,
  type AccountSignal,
} from '~/api/signals';
import { standardColumnPreferencesApi } from '~/api/standardColumnPreferences';
import { AccountLogo } from '~/components/AccountLogo';
import { ConfirmDialog } from '~/components/admin/ConfirmDialog';
import { Sheet } from '~/components/admin/Sheet';
import { Toaster } from '~/components/admin/Toasts';
import { toast } from '~/components/admin/toast';
import { ColumnHeaderMenu } from '~/components/columns/ColumnHeaderMenu';
import {
  SignalsSheet,
  type SignalsTab,
} from '~/components/columns/SignalsSheet';
import { useStandardColumnVisibility } from '~/components/columns/useStandardColumnVisibility';
import { SMART_COLUMNS_REFRESHED_EVENT } from '~/components/documents/events';
import { SignalSubscriptionBell } from '~/components/notifications/SignalSubscriptionBell';
import { useStandardSubscriptions } from '~/components/notifications/useStandardSubscriptions';

const PAGE_SIZE = 20;
const SEARCH_DEBOUNCE_MS = 300;

export function Accounts() {
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [page, setPage] = useState(1);
  const [pageItems, setPageItems] = useState<ClientSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [signals, setSignals] = useState<AccountSignal[] | undefined>(
    undefined
  );
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [signalDialog, setSignalDialog] = useState<{
    accountId: string;
    name: string;
    type: string;
    items: AccountSignal[];
    anchorEl?: HTMLElement | null;
    anchor: { top: number; bottom: number; left: number; right: number };
  } | null>(null);
  // Bumped by every signals fetch so only the newest result is applied.
  const signalsRequestRef = useRef(0);

  // Debounce the search box — the query filters server-side across the
  // full account base, and a new search always restarts from page 1.
  useEffect(() => {
    const id = setTimeout(() => {
      setDebouncedQuery(query.trim());
      setPage(1);
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(id);
  }, [query]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    const offset = (page - 1) * PAGE_SIZE;
    const search = debouncedQuery ? debouncedQuery : undefined;
    api
      .accountsPage({ limit: PAGE_SIZE, offset, search })
      .then(async (pageData) => {
        if (cancelled) return;
        const items = pageData.items;
        setPageItems(items);
        setTotal(pageData.total);
        // Signals for just this page's accounts — not the whole base.
        const ids = items.map((c) => c.account_id);
        const requestId = ++signalsRequestRef.current;
        const sigs = ids.length > 0 ? await signalColumnsApi.list(ids) : [];
        if (cancelled) return;
        // Skip if a newer column-change refetch already landed.
        if (requestId === signalsRequestRef.current) {
          setSignals(Array.isArray(sigs) ? sigs : []);
        }
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(
          err instanceof Error ? err.message : 'Failed to load accounts'
        );
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [page, debouncedQuery]);

  // Reload just this page's signals (no accounts refetch, no skeleton) —
  // used after the user shows, creates or edits a smart column.
  const pageItemsRef = useRef(pageItems);
  pageItemsRef.current = pageItems;
  const refetchSignals = useCallback((): Promise<void> => {
    const ids = pageItemsRef.current.map((c) => c.account_id);
    if (ids.length === 0) return Promise.resolve();
    const requestId = ++signalsRequestRef.current;
    return signalColumnsApi
      .list(ids)
      .then((sigs) => {
        if (requestId !== signalsRequestRef.current) return;
        setSignals(Array.isArray(sigs) ? sigs : []);
      })
      .catch((err) => {
        if (requestId !== signalsRequestRef.current) return;
        toast.error("Couldn't refresh the accounts table", {
          description: err instanceof Error ? err.message : undefined,
        });
      });
  }, []);

  // Prototype: reload cells after a simulated smart column refresh.
  useEffect(() => {
    const onRefreshed = () => void refetchSignals();
    window.addEventListener(SMART_COLUMNS_REFRESHED_EVENT, onRefreshed);
    return () => window.removeEventListener(SMART_COLUMNS_REFRESHED_EVENT, onRefreshed);
  }, [refetchSignals]);

  // Per-user show/hide of standard smart columns (Signals → Standard Signals).
  const columnVisibility = useStandardColumnVisibility({
    signals: signals ?? [],
    refetchSignals,
  });

  const { hiddenTitles } = columnVisibility;
  // Drag-and-drop reorder: the order the user just chose, shown right away
  // while it saves; cleared once the refetched signals carry it.
  const [orderOverride, setOrderOverride] = useState<readonly string[] | null>(
    null
  );
  const columns = useMemo(() => {
    const base = signalColumns(signals ?? []).filter(
      (t) => !hiddenTitles.has(t)
    );
    if (!orderOverride) return base;
    const inBase = new Set(base);
    const chosen = orderOverride.filter((t) => inBase.has(t));
    const chosenSet = new Set(chosen);
    return [...chosen, ...base.filter((t) => !chosenSet.has(t))];
  }, [signals, hiddenTitles, orderOverride]);
  const byAccount = useMemo(() => groupSignals(signals ?? []), [signals]);

  // The user's own (personal) smart columns — created/edited in the
  // Signals panel's Custom Signals tab.
  const personalByTitle = useMemo(
    () => personalSignalsFromRows(signals ?? []),
    [signals]
  );
  const [signalsPanel, setSignalsPanel] = useState<{
    open: boolean;
    tab: SignalsTab;
    editing: PersonalSignal | null;
  }>({ open: false, tab: 'custom', editing: null });
  // Standard column title -> its show/hide option (header ⋮ → Hide column).
  const standardOptionByTitle = useMemo(
    () => new Map(columnVisibility.options.map((o) => [o.title, o])),
    [columnVisibility.options]
  );

  // ---- Column reordering (drag a header, or ⋮ → Move left / right) -------
  // Saved per user via each column's preference (column_order). The move
  // shows instantly; saves run in the background without touching the
  // headers (no disabled/re-enabled flash). Moves made while a save is in
  // flight are queued and saved next, computed from the order values the
  // server holds after the previous save.
  const signalsRef = useRef(signals);
  signalsRef.current = signals;
  const lookupRef = useRef({ personalByTitle, standardOptionByTitle });
  lookupRef.current = { personalByTitle, standardOptionByTitle };
  const desiredOrderRef = useRef<readonly string[] | null>(null);
  const savingOrderRef = useRef(false);

  const saveColumnOrder = async () => {
    if (savingOrderRef.current) return; // the running loop picks it up
    savingOrderRef.current = true;
    // Order values the server holds — kept in step with each successful save.
    const serverOrder = columnOrderByTitle(signalsRef.current ?? []);
    try {
      for (;;) {
        const target = desiredOrderRef.current;
        if (!target) break;
        const updates = columnOrderUpdates(target, serverOrder);
        const { personalByTitle: personal, standardOptionByTitle: standard } =
          lookupRef.current;
        await Promise.all(
          updates.map(({ title, order }) => {
            const p = personal.get(title);
            if (p) return personalSignalsApi.setOrder(p.id, order);
            const s = standard.get(title);
            if (s) return standardColumnPreferencesApi.setOrder(s.id, order);
            return Promise.resolve();
          })
        );
        for (const { title, order } of updates) serverOrder.set(title, order);
        if (desiredOrderRef.current !== target) continue; // moved again
        // Saved: write the new order values into the loaded rows and drop
        // the override in the same render — the table doesn't change, and
        // no reload is needed.
        desiredOrderRef.current = null;
        setSignals((prev) =>
          prev?.map((row) => {
            const order = serverOrder.get(row.signal_title);
            return order === undefined || row.column_order === order
              ? row
              : { ...row, column_order: order };
          })
        );
        setOrderOverride(null);
        break;
      }
    } catch (err) {
      // Some saves may have landed — reload so the table matches the server.
      desiredOrderRef.current = null;
      toast.error("Couldn't save the column order", {
        description: err instanceof Error ? err.message : undefined,
      });
      await refetchSignals();
      setOrderOverride(null);
    } finally {
      savingOrderRef.current = false;
    }
  };

  const reorderColumn = (
    from: string,
    to: string,
    place: 'before' | 'after'
  ) => {
    const next = moveColumnInOrder(columns, from, to, place);
    if (next === columns) return;
    setOrderOverride(next);
    desiredOrderRef.current = next;
    void saveColumnOrder();
  };

  const [dragging, setDragging] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<{
    title: string;
    place: 'before' | 'after';
  } | null>(null);
  const endDrag = () => {
    setDragging(null);
    setDropTarget(null);
  };

  // Column title -> its prompt, from the GET /signal-columns rows (every
  // row carries signal_prompt, standard and personal alike).
  const promptByTitle = useMemo(() => {
    const map = new Map<string, string>();
    for (const row of signals ?? []) {
      const prompt =
        typeof row.signal_prompt === 'string' ? row.signal_prompt.trim() : '';
      if (prompt && !map.has(row.signal_title)) {
        map.set(row.signal_title, prompt);
      }
    }
    return map;
  }, [signals]);
  // Header ⋮ → View instructions (read-only side panel).
  const [viewingPrompt, setViewingPrompt] = useState<{
    title: string;
    prompt: string;
    personal: PersonalSignal | null;
  } | null>(null);

  // Header ⋮ → Delete on a personal column: confirm, then delete.
  const [deletingPersonal, setDeletingPersonal] =
    useState<PersonalSignal | null>(null);
  const [deletingBusy, setDeletingBusy] = useState(false);
  async function deletePersonal(signal: PersonalSignal) {
    const label = signalTypeLabel(signal.signal_title);
    setDeletingBusy(true);
    try {
      await personalSignalsApi.delete(signal.id);
      toast.success(`Deleted “${label}”`, {
        description: 'It has been removed from your Accounts table.',
      });
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        toast.error('This smart column no longer exists');
      } else if (
        err instanceof ApiError &&
        (err.status === 401 || err.status === 403)
      ) {
        toast.error("You don't have access to delete this column");
      } else {
        toast.error(`Couldn't delete “${label}”`, {
          description: err instanceof Error ? err.message : undefined,
        });
        return;
      }
    } finally {
      setDeletingBusy(false);
      setDeletingPersonal(null);
    }
    refetchSignals();
    subscriptions.reload();
  }
  // Everything a new title must not clash with: every column in the table
  // plus standard columns the user has hidden.
  const existingTitles = useMemo(
    () =>
      new Set([
        ...signalColumns(signals ?? []),
        ...columnVisibility.options.map((o) => o.title),
      ]),
    [signals, columnVisibility.options]
  );

  // Email-notification bells for every signed-in user, admins included —
  // each user only ever changes their own subscriptions.
  const subscriptions = useStandardSubscriptions();
  // A column gets a bell only when its title is in the subscriptions list,
  // so that list is reloaded whenever columns are created or deleted.
  const subscriptionByTitle = useMemo(
    () => new Map(subscriptions.items.map((item) => [item.key, item])),
    [subscriptions.items]
  );
  useEffect(() => {
    if (subscriptions.error) {
      toast.error("Couldn't load your email notification settings", {
        description: subscriptions.error,
        action: { label: 'Retry', onClick: subscriptions.reload },
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subscriptions.error]);

  // Rows follow server order (id ASC) — no client-side sort/filter, so the
  // page matches `GET /accounts` exactly.
  const rows = pageItems.map((c) => ({
    accountId: c.account_id,
    name: c.hospital_name,
    hasLogo: c.has_logo,
  }));

  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const start = total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const end = Math.min(page * PAGE_SIZE, total);

  return (
    // Content sits 30px from each edge: main's px-6 (24px) + this mx (6px).
    <div className="mx-1.5 flex flex-col gap-5">
      <div className="flex items-center justify-between gap-3">
        <div className="relative min-w-0 flex-1">
          <Search
            size={16}
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-gray-400"
          />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search accounts…"
            aria-label="Search accounts"
            className="h-10 w-full max-w-xs rounded-lg border border-gray-300 bg-white pr-3 pl-9 text-sm text-gray-900 outline-hidden placeholder:text-gray-400 focus:border-brand-500"
          />
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            aria-haspopup="dialog"
            onClick={() =>
              setSignalsPanel({ open: true, tab: 'custom', editing: null })
            }
            className="flex h-10 items-center gap-2 rounded-lg border border-gray-300 bg-white px-3 text-sm font-medium text-gray-700 outline-hidden hover:bg-gray-50 focus-visible:ring-2 focus-visible:ring-brand-500"
          >
            <Columns3 size={16} aria-hidden="true" />
            Columns
          </button>
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-gray-200 bg-white">
        {loading && !signals ? (
          <div className="flex flex-col gap-3 p-5">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="h-10 animate-pulse rounded bg-gray-100" />
            ))}
          </div>
        ) : error ? (
          <p
            role="alert"
            className="px-6 py-12 text-center text-sm text-red-700"
          >
            Couldn&apos;t load accounts. {error}
          </p>
        ) : rows.length === 0 ? (
          <div className="flex flex-col items-center gap-3 px-6 py-14 text-center">
            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-gray-100 text-gray-500">
              <Building2 size={20} aria-hidden="true" />
            </span>
            <p className="text-sm font-medium text-gray-900">
              No accounts found
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table
              className="w-full table-fixed text-left"
              style={{ minWidth: `${(columns.length + 1) * 280}px` }}
            >
              <thead>
                <tr className="border-b border-gray-100 bg-gray-50 text-sm font-semibold text-gray-700">
                  <th
                    style={{ width: 280, minWidth: 280 }}
                    className="sticky left-0 z-20 bg-gray-50 px-5 py-2.5 shadow-[inset_-1px_0_0_0_#f3f4f6]"
                  >
                    Account
                  </th>
                  {columns.map((type, i) => {
                    const subscription = subscriptionByTitle.get(type);
                    const personal = personalByTitle.get(type);
                    const standardOption = personal
                      ? undefined
                      : standardOptionByTitle.get(type);
                    const label = signalTypeLabel(type);
                    // Every column: View instructions. Personal: + Edit, Delete.
                    // Standard: + Hide (shown again from Signals →
                    // Standard Signals).
                    const viewPromptAction = {
                      label: 'View prompt',
                      icon: FileText,
                      onSelect: () =>
                        setViewingPrompt({
                          title: label,
                          prompt:
                            personal?.signal_prompt.trim() ||
                            promptByTitle.get(type) ||
                            '',
                          personal: personal ?? null,
                        }),
                    };
                    const typeActions = personal
                      ? [
                          {
                            label: 'Edit',
                            icon: Pencil,
                            onSelect: () =>
                              setSignalsPanel({
                                open: true,
                                tab: 'custom' as const,
                                editing: personal,
                              }),
                          },
                          {
                            label: 'Delete',
                            icon: Trash2,
                            danger: true,
                            onSelect: () => setDeletingPersonal(personal),
                          },
                        ]
                      : standardOption
                        ? [
                            {
                              label: 'Hide column',
                              icon: EyeOff,
                              disabled: columnVisibility.pending.has(
                                standardOption.id
                              ),
                              onSelect: () =>
                                void columnVisibility.toggle(
                                  standardOption.id,
                                  false
                                ),
                            },
                          ]
                        : [];
                    const moveActions = [
                      {
                        label: 'Move left',
                        icon: ArrowLeft,
                        disabled: i === 0,
                        onSelect: () =>
                          reorderColumn(type, columns[i - 1], 'before'),
                      },
                      {
                        label: 'Move right',
                        icon: ArrowRight,
                        disabled: i === columns.length - 1,
                        onSelect: () =>
                          reorderColumn(type, columns[i + 1], 'after'),
                      },
                    ];
                    const menuActions = [
                      viewPromptAction,
                      ...moveActions,
                      ...typeActions,
                    ];
                    const canDrag = columns.length > 1;
                    const dropHere =
                      dropTarget?.title === type && dragging !== type
                        ? dropTarget.place
                        : null;
                    return (
                      <th
                        key={type}
                        style={{ width: 280, minWidth: 280 }}
                        draggable={canDrag}
                        onDragStart={(e) => {
                          setDragging(type);
                          e.dataTransfer.effectAllowed = 'move';
                          // Firefox needs data set for the drag to start.
                          e.dataTransfer.setData('text/plain', type);
                        }}
                        onDragOver={(e) => {
                          if (!dragging || dragging === type) return;
                          e.preventDefault();
                          e.dataTransfer.dropEffect = 'move';
                          const rect = e.currentTarget.getBoundingClientRect();
                          const place =
                            e.clientX < rect.left + rect.width / 2
                              ? 'before'
                              : 'after';
                          if (
                            dropTarget?.title !== type ||
                            dropTarget.place !== place
                          ) {
                            setDropTarget({ title: type, place });
                          }
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          if (dragging && dropTarget?.title === type) {
                            reorderColumn(dragging, type, dropTarget.place);
                          }
                          endDrag();
                        }}
                        onDragEnd={endDrag}
                        className={`group/col relative select-none px-4 py-2.5 ${
                          i === 0 ? '' : 'border-l border-gray-100'
                        } ${dragging === type ? 'opacity-40' : ''} ${
                          canDrag ? 'cursor-grab active:cursor-grabbing' : ''
                        }`}
                      >
                        {/* Drop position indicator */}
                        {dropHere && (
                          <span
                            aria-hidden="true"
                            className={`pointer-events-none absolute inset-y-0 z-10 w-0.5 bg-brand-500 ${
                              dropHere === 'before' ? '-left-px' : '-right-px'
                            }`}
                          />
                        )}
                        <span className="flex items-center justify-between gap-2">
                          <span className="flex min-w-0 items-center gap-1.5">
                            {canDrag && (
                              <span
                                title="Drag to reorder"
                                className="-ml-2 flex shrink-0 text-gray-300 opacity-0 transition-opacity group-hover/col:opacity-100"
                              >
                                <GripVertical size={14} aria-hidden="true" />
                              </span>
                            )}
                            {/* Type icon: one person = personal, group = standard. */}
                            {personal ? (
                              <span
                                title="Personal column — only you can see it"
                                className="flex shrink-0 text-gray-400"
                              >
                                <UserRound
                                  size={14}
                                  aria-label="Personal column"
                                />
                              </span>
                            ) : (
                              <span
                                title="Standard column — shared with every user"
                                className="flex shrink-0 text-gray-400"
                              >
                                <Users size={14} aria-label="Standard column" />
                              </span>
                            )}
                            <span className="min-w-0 truncate" title={label}>
                              {label}
                            </span>
                          </span>
                          <span className="flex shrink-0 items-center gap-1">
                            {subscription && (
                              <SignalSubscriptionBell
                                label={label}
                                item={subscription}
                                onToggle={(key, next) =>
                                  void subscriptions.toggle(key, next)
                                }
                              />
                            )}
                            <ColumnHeaderMenu
                              label={label}
                              actions={menuActions}
                            />
                          </span>
                        </span>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {rows.map((row) => (
                  // bg-white on the row so the sticky first cell has an
                  // opaque, hover-reactive background (bg-inherit).
                  <tr key={row.accountId} className="bg-white hover:bg-gray-50">
                    <td
                      style={{ width: 280, minWidth: 280 }}
                      className="sticky left-0 z-10 bg-inherit px-5 py-3 align-top shadow-[inset_-1px_0_0_0_#f3f4f6]"
                    >
                      <button
                        type="button"
                        onClick={() =>
                          navigate(
                            `/accounts/${encodeURIComponent(row.accountId)}`
                          )
                        }
                        // Hover shows the full name (the cell truncates it).
                        title={row.name}
                        // Dev label: exposes the id in DevTools/screen readers
                        // without rendering it on screen.
                        aria-label={`${row.name} (${row.accountId})`}
                        className="flex w-full items-center gap-2.5 text-left outline-hidden hover:underline focus-visible:ring-2 focus-visible:ring-brand-500"
                      >
                        <AccountLogo
                          accountId={row.accountId}
                          name={row.name}
                          hasLogo={row.hasLogo}
                          size={24}
                        />
                        <span className="min-w-0 flex-1 truncate text-xs font-medium text-brand-600 underline">
                          {row.name}
                        </span>
                      </button>
                    </td>
                    {columns.map((type, i) => {
                      // i === 0 borders the frozen Account cell — seam comes
                      // from its 1px inset shadow, so no border here (else 2px).
                      const divider =
                        i === 0 ? '' : 'border-l border-gray-100 ';
                      const cell =
                        byAccount.get(row.accountId)?.get(type) ?? [];
                      const [latest] = cell;
                      const preview = latest ? signalText(latest) : '';
                      if (!latest || !preview) {
                        return (
                          <td
                            key={type}
                            style={{ width: 280, minWidth: 280 }}
                            className={`${divider}px-4 py-3 align-top`}
                          >
                            <span className="text-xs text-gray-400">
                              No data found
                            </span>
                          </td>
                        );
                      }
                      return (
                        <SignalCell
                          key={type}
                          type={type}
                          cell={cell}
                          preview={preview}
                          divider={divider}
                          onExpand={(anchorEl, anchor) => {
                            setSignalDialog({
                              accountId: row.accountId,
                              name: row.name,
                              type,
                              items: cell,
                              anchorEl,
                              anchor,
                            });
                          }}
                        />
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {!loading && !error && total > 0 && (
          <div className="flex items-center justify-between border-t border-gray-100 px-4 py-2.5 text-xs text-gray-500">
            <span>
              Showing {start}-{end} of {total.toLocaleString()} accounts
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1 || loading}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="rounded-lg border border-gray-200 px-3 py-1 font-medium text-gray-600 outline-hidden hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Previous
              </button>
              <span>
                Page {page} of {pageCount}
              </span>
              <button
                type="button"
                disabled={page >= pageCount || loading}
                onClick={() => setPage((p) => Math.min(pageCount, p + 1))}
                className="rounded-lg border border-gray-200 px-3 py-1 font-medium text-gray-600 outline-hidden hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>

      {signalDialog && (
        <SignalListPopover
          key={`${signalDialog.accountId}::${signalDialog.type}`}
          accountName={signalDialog.name}
          signalType={signalDialog.type}
          items={signalDialog.items}
          anchorEl={signalDialog.anchorEl ?? null}
          anchor={signalDialog.anchor}
          onClose={() => setSignalDialog(null)}
        />
      )}

      <SignalsSheet
        open={signalsPanel.open}
        tab={signalsPanel.tab}
        onTabChange={(tab) => setSignalsPanel((s) => ({ ...s, tab }))}
        editing={signalsPanel.editing}
        existingTitles={existingTitles}
        onClose={() => setSignalsPanel((s) => ({ ...s, open: false }))}
        onSaved={() => {
          refetchSignals();
          // A newly created column gets its notification subscription
          // server-side — reload so its bell shows without a page refresh.
          subscriptions.reload();
        }}
        standard={{
          options: columnVisibility.options,
          pending: columnVisibility.pending,
          isLoading: columnVisibility.isLoading,
          error: columnVisibility.error,
          onRetry: columnVisibility.reload,
          onToggle: (id, show) => void columnVisibility.toggle(id, show),
        }}
      />

      <Sheet
        open={viewingPrompt !== null}
        onClose={() => setViewingPrompt(null)}
        title={viewingPrompt?.title ?? ''}
        description={
          viewingPrompt?.personal
            ? 'Personal column — only you can see it.'
            : 'Standard column — shared with every user.'
        }
        footer={
          viewingPrompt?.personal ? (
            <button
              type="button"
              onClick={() => {
                const personal = viewingPrompt.personal;
                setViewingPrompt(null);
                setSignalsPanel({
                  open: true,
                  tab: 'custom',
                  editing: personal,
                });
              }}
              className="flex items-center gap-2 rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700"
            >
              <Pencil size={14} aria-hidden="true" />
              Edit
            </button>
          ) : undefined
        }
      >
        <div className="flex flex-col gap-1.5">
          <p className="text-sm font-medium text-gray-700">Instructions</p>
          {viewingPrompt?.prompt ? (
            <p className="rounded-lg border border-gray-200 bg-gray-50 p-3 text-sm leading-relaxed whitespace-pre-wrap break-words text-gray-800">
              {viewingPrompt.prompt}
            </p>
          ) : (
            <p className="text-sm text-gray-500">
              No instructions available for this column.
            </p>
          )}
        </div>
      </Sheet>

      <ConfirmDialog
        open={deletingPersonal !== null}
        busy={deletingBusy}
        title={`Delete “${
          deletingPersonal ? signalTypeLabel(deletingPersonal.signal_title) : ''
        }”?`}
        confirmLabel="Delete column"
        onCancel={() => {
          if (!deletingBusy) setDeletingPersonal(null);
        }}
        onConfirm={() => {
          if (deletingPersonal) void deletePersonal(deletingPersonal);
        }}
      >
        <p>
          This removes your personal column and its results from your Accounts
          table. This can&apos;t be undone.
        </p>
      </ConfirmDialog>

      <Toaster />
    </div>
  );
}

function SignalCell({
  type,
  cell,
  preview,
  divider,
  onExpand,
}: {
  type: string;
  cell: AccountSignal[];
  preview: string;
  divider: string;
  onExpand: (
    anchorEl: HTMLElement,
    anchor: { top: number; bottom: number; left: number; right: number }
  ) => void;
}) {
  const textRef = useRef<HTMLParagraphElement>(null);
  const [isTruncated, setIsTruncated] = useState(() => {
    return (
      preview.includes('...') ||
      preview.includes('…') ||
      preview.length > 90 ||
      preview.includes('\n')
    );
  });

  useEffect(() => {
    const el = textRef.current;
    if (!el) return;

    const checkTruncated = () => {
      if (el.clientHeight > 0) {
        // Line-clamp adds '...' when scrollHeight exceeds clientHeight
        setIsTruncated(
          el.scrollHeight > el.clientHeight + 1 ||
            preview.includes('...') ||
            preview.includes('…')
        );
      } else {
        setIsTruncated(
          preview.includes('...') ||
            preview.includes('…') ||
            preview.length > 90 ||
            preview.includes('\n')
        );
      }
    };

    checkTruncated();

    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(checkTruncated);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', checkTruncated);
    return () => window.removeEventListener('resize', checkTruncated);
  }, [preview]);

  const canExpand = isTruncated || cell.length > 1;

  return (
    <td
      style={{ width: 280, minWidth: 280 }}
      className={`${divider}px-4 py-3 align-top`}
    >
      <div className="group relative flex w-full min-w-0 flex-col gap-0.5">
        <p
          ref={textRef}
          className="line-clamp-2 text-xs break-words text-gray-800"
        >
          {preview}
        </p>
        {canExpand && (
          <button
            type="button"
            aria-label={`Expand ${signalTypeLabel(type)} signal`}
            onClick={(e) => {
              const td = e.currentTarget.closest('td') ?? e.currentTarget;
              const r = td.getBoundingClientRect();
              onExpand(td, {
                top: r.top,
                bottom: r.bottom,
                left: r.left,
                right: r.right,
              });
            }}
            className="absolute top-0 right-0 rounded-md border border-gray-200 bg-white p-1 text-gray-500 opacity-0 shadow-xs transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100 hover:text-gray-900"
          >
            <Expand size={14} />
          </button>
        )}
      </div>
    </td>
  );
}

function SignalListPopover({
  accountName,
  signalType,
  items,
  anchorEl,
  anchor,
  onClose,
}: {
  accountName: string;
  signalType: string;
  items: AccountSignal[];
  anchorEl: HTMLElement | null;
  anchor: { top: number; bottom: number; left: number; right: number };
  onClose: () => void;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [pos, setPos] = useState(() => computePos(anchor));
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const requestClose = () => {
    if (leaving) return;
    setLeaving(true);
    setTimeout(() => onCloseRef.current(), 150);
  };
  const closeRef = useRef(requestClose);
  closeRef.current = requestClose;

  useEffect(() => {
    const id = requestAnimationFrame(() => setVisible(true));
    return () => cancelAnimationFrame(id);
  }, []);

  // Keep the popover glued to the invoking cell during any scroll/resize.
  useEffect(() => {
    const update = () => {
      const r = anchorEl?.getBoundingClientRect() ?? anchor;
      // Anchor scrolled out of view (under the topbar / off-screen):
      // dismiss instead of leaving a orphaned floating panel.
      if (
        r.bottom < MIN_TOP ||
        r.top > window.innerHeight - 8 ||
        r.right < 0 ||
        r.left > window.innerWidth
      ) {
        closeRef.current();
        return;
      }
      setPos(
        computePos({
          top: r.top,
          bottom: r.bottom,
          left: r.left,
          right: r.right,
        })
      );
    };
    update();
    document.addEventListener('scroll', update, { capture: true });
    window.addEventListener('resize', update);
    return () => {
      document.removeEventListener('scroll', update, { capture: true });
      window.removeEventListener('resize', update);
    };
  }, [anchorEl, anchor]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') requestClose();
    };
    const onPointerDown = (e: PointerEvent) => {
      if (!panelRef.current?.contains(e.target as Node)) requestClose();
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointerDown);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [leaving]);

  if (typeof document === 'undefined') return null;

  const shown = visible && !leaving;

  return createPortal(
    <div
      ref={panelRef}
      role="dialog"
      aria-label={`${signalTypeLabel(signalType)} signals for ${accountName}`}
      style={{
        position: 'fixed',
        left: pos.left,
        top: pos.styleTop,
        width: pos.width,
        maxHeight: pos.maxHeight,
        zIndex: 90,
        opacity: shown ? 1 : 0,
        transform: shown
          ? 'translateY(0) scale(1)'
          : 'translateY(4px) scale(0.98)',
        transition: 'opacity 150ms ease, transform 150ms ease',
      }}
      className="flex flex-col overflow-hidden rounded-lg border border-gray-200 bg-white shadow-xl"
    >
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-gray-100 px-3 py-2">
        <div className="min-w-0">
          <h2 className="truncate text-xs font-semibold text-gray-900">
            {signalTypeLabel(signalType)}
          </h2>
        </div>
        <button
          type="button"
          onClick={requestClose}
          aria-label="Close signals panel"
          className="shrink-0 rounded-md p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-600"
        >
          <X size={14} />
        </button>
      </div>
      <ul className="min-h-0 flex-1 space-y-2 overflow-x-hidden overflow-y-auto p-2.5">
        {items.map((item) => (
          <li
            key={item.id}
            className="min-w-0 overflow-hidden rounded-lg border border-gray-200 bg-white"
          >
            <SignalItemContent item={item} />
          </li>
        ))}
      </ul>
    </div>,
    document.body
  );
}

// Topbar is h-14 (56px). The popover must never slide under it (it renders
// at z-90, below the topbar's z-100) and must clear the vertical scrollbar.
const TOPBAR_H = 56;
const MIN_TOP = TOPBAR_H + 8;

function computePos(anchor: {
  top: number;
  bottom: number;
  left: number;
  right: number;
}): {
  width: number;
  left: number;
  maxHeight: number;
  styleTop: number;
} {
  const width = 280;
  // clientWidth excludes the vertical scrollbar, so the panel can never
  // overlap it; innerWidth would let it slide underneath the scrollbar.
  const viewportW =
    (typeof document !== 'undefined'
      ? document.documentElement.clientWidth
      : window.innerWidth) || window.innerWidth;
  // Left edge lines up with the invoking cell (clamped to stay on screen).
  const left = Math.max(8, Math.min(anchor.left, viewportW - width - 8));
  // Always directly below the cell — never flips above it. Snapped under
  // topbar range it just clears MIN_TOP (anchor is dismissed once it scrolls
  // that far up).
  const styleTop = Math.max(anchor.bottom + 8, MIN_TOP);
  // Shrink to the space actually available below the cell. The 120px floor
  // keeps the panel usable on bottom rows; if the viewport had even less,
  // the scroll listener re-anchors it as soon as the user scrolls.
  const maxHeight = Math.max(
    120,
    Math.min(window.innerHeight * 0.55, window.innerHeight - styleTop - 8)
  );
  return { width, left, maxHeight, styleTop };
}

/**
 * Checks whether a signal represents an actual change or finding.
 * If text indicates "no change found", "no confirmed changes", etc., returns false
 * so that unnecessary expand buttons/popovers are hidden.
 */
export function hasSignalChange(
  text: string | null | undefined,
  items?: AccountSignal[]
): boolean {
  if (items && items.length > 0) {
    return items.some((it) => hasSignalChange(signalText(it)));
  }

  if (!text || typeof text !== 'string') return false;
  const clean = text.trim();
  if (!clean) return false;

  const lower = clean.toLowerCase();

  // Explicit positive prefix
  if (/^yes\b/i.test(clean)) return true;

  // Explicit negative prefixes for changes/signals
  if (
    /^no\s+(?:confirmed|relevant|significant|recent|leadership|c-suite|executive|new|active)?\s*changes?/i.test(
      clean
    )
  ) {
    return false;
  }

  if (
    /^no\s+(?:new|active|recent|relevant|confirmed|significant)\b/i.test(clean)
  ) {
    return false;
  }

  if (
    /^(?:none|no\s+data|no\s+information|no\s+records?|no\s+findings?)\s+(?:found|identified|reported|captured|available)?/i.test(
      clean
    )
  ) {
    return false;
  }

  // "No. Facts: ..." or "No, facts: ..." or "No. ..."
  if (/^no\b[.,;:—\-\s]/i.test(clean)) {
    if (
      /^no\b[.,;:—\-\s]+(?:facts?:?\s*)?(?:no\b|none\b|not\b|neither\b|there\s+(?:are|is)\s+no\b)/i.test(
        clean
      ) ||
      /none\s+identified|no\s+active|no\s+confirmed|no\s+changes|no\s+relevant|not\s+identified|not\s+found|no\s+evidence|none\s+found/i.test(
        lower
      )
    ) {
      return false;
    }
  }

  return true;
}

interface ExtractedSignalSource {
  index: number;
  url: string;
  title?: string;
}

function parseSignalItem(item: AccountSignal): {
  bodyText: string;
  sources: ExtractedSignalSource[];
} {
  const fullText = signalText(item);
  let bodyText = fullText;
  const sourcesMap = new Map<string, ExtractedSignalSource>();

  const addSource = (urlCandidate: string, title?: string) => {
    if (!urlCandidate || typeof urlCandidate !== 'string') return;
    let url = urlCandidate.trim();
    url = url.replace(/^\[+|\]+$/g, '').replace(/[),;.\s]+$/, '');
    if (!url) return;
    if (!/^https?:\/\//i.test(url)) {
      if (/^(www\.|[a-zA-Z0-9-]+\.[a-zA-Z]{2,})/i.test(url)) {
        url = `https://${url}`;
      }
    }
    if (!sourcesMap.has(url)) {
      sourcesMap.set(url, {
        index: sourcesMap.size + 1,
        url,
        title: title?.trim() || url,
      });
    }
  };

  // 1. Direct fields: sources, citations, source
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const anyItem = item as any;
  const directSources = anyItem.sources ?? anyItem.citations ?? anyItem.source;
  if (Array.isArray(directSources)) {
    for (const s of directSources) {
      if (typeof s === 'string') {
        const urls = s.match(/https?:\/\/[^\s,]+/gi);
        if (urls) {
          for (const u of urls) addSource(u);
        } else {
          addSource(s);
        }
      } else if (s && typeof s === 'object') {
        const u = s.url || s.link || s.uri || s.source;
        if (typeof u === 'string') addSource(u, s.title || s.source);
      }
    }
  } else if (typeof directSources === 'string' && directSources.trim()) {
    const urls = directSources.match(/https?:\/\/[^\s,]+/gi);
    if (urls) {
      for (const u of urls) addSource(u);
    } else {
      addSource(directSources);
    }
  }

  // 2. Extract and remove markdown citation links like [1](https://...) or [1] (https://...)
  bodyText = bodyText.replace(
    /\[(\d+)\]\s*\((https?:\/\/[^\s)]+)\)/gi,
    (_m, idxStr, url) => {
      addSource(url);
      return `[${idxStr}]`;
    }
  );

  // 3. Extract and remove standalone parenthesized URLs like (https://...)
  bodyText = bodyText.replace(/\s*\((https?:\/\/[^\s)]+)\)/gi, (_m, url) => {
    addSource(url);
    return '';
  });

  // 4. Trailing "Source:" / "Sources:" section in body text
  const sourceHeadingRegex =
    /(?:(?:\r?\n)+|\s+)(?:Sources?|References?)\s*:\s*([\s\S]+)$/i;
  const headingMatch = bodyText.match(sourceHeadingRegex);
  if (headingMatch && headingMatch.index !== undefined) {
    const sectionText = headingMatch[1];
    const urls = sectionText.match(/https?:\/\/[^\s)\]]+/gi);
    if (urls && urls.length > 0) {
      bodyText = bodyText.slice(0, headingMatch.index).trim();
      for (const u of urls) addSource(u);
    } else {
      const domains = sectionText.match(
        /(?:[a-zA-Z0-9-]+\.)+[a-zA-Z]{2,}[^\s)\]]*/gi
      );
      if (domains && domains.length > 0) {
        bodyText = bodyText.slice(0, headingMatch.index).trim();
        for (const d of domains) addSource(d);
      }
    }
  }

  // 5. Numbered URL list at the end
  const numberedListRegex = /(?:(?:\r?\n)+\s*\d+\.\s+https?:\/\/[^\s]+)+$/i;
  const numListMatch = bodyText.match(numberedListRegex);
  if (numListMatch && numListMatch.index !== undefined) {
    const sectionText = numListMatch[0];
    const urls = sectionText.match(/https?:\/\/[^\s)\]]+/gi);
    if (urls && urls.length > 0) {
      bodyText = bodyText.slice(0, numListMatch.index).trim();
      for (const u of urls) addSource(u);
    }
  }

  // 6. Fallback if no sources found yet: look for raw URLs
  if (sourcesMap.size === 0) {
    const allUrls = bodyText.match(/https?:\/\/[^\s)\]]+/gi);
    if (allUrls && allUrls.length > 0) {
      for (const u of allUrls) addSource(u);
    }
  }

  return {
    bodyText,
    sources: Array.from(sourcesMap.values()),
  };
}

const SUPERSCRIPT_MAP: Record<string, number> = {
  '¹': 1,
  '²': 2,
  '³': 3,
  '⁴': 4,
  '⁵': 5,
  '⁶': 6,
  '⁷': 7,
  '⁸': 8,
  '⁹': 9,
};

function renderFormattedBody(
  text: string,
  sources: ExtractedSignalSource[]
): React.ReactNode {
  // Tokenize for [1], [2], unicode superscripts ¹ ², markdown links [title](url), or raw URLs
  const tokenRegex =
    /(\[(\d+)\]|([¹²³⁴⁵⁶⁷⁸⁹])|\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)|(https?:\/\/[^\s)\]]+))/g;
  const parts: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }

    const citationIdx = match[2]
      ? parseInt(match[2], 10)
      : match[3]
        ? SUPERSCRIPT_MAP[match[3]]
        : null;

    if (citationIdx !== null) {
      // Citation badge: small lavender pill in superscript matching design system
      const targetSource =
        sources.find((s) => s.index === citationIdx) ??
        sources[citationIdx - 1] ??
        sources[0];

      if (targetSource?.url) {
        parts.push(
          <a
            key={`cite-${match.index}`}
            href={targetSource.url}
            target="_blank"
            rel="noopener noreferrer"
            className="mx-0.5 inline-flex h-4 min-w-4 items-center justify-center rounded bg-brand-100 px-1 align-super text-[10px] font-bold text-brand-700 no-underline transition-colors hover:bg-brand-200"
            title={targetSource.title || targetSource.url}
          >
            {citationIdx}
          </a>
        );
      } else {
        parts.push(
          <span
            key={`cite-${match.index}`}
            className="mx-0.5 inline-flex h-4 min-w-4 items-center justify-center rounded bg-brand-100 px-1 align-super text-[10px] font-bold text-brand-700"
          >
            {citationIdx}
          </span>
        );
      }
    } else if (match[4] && match[5]) {
      // Markdown link [title](url) — never show raw URL text
      parts.push(
        <a
          key={`md-${match.index}`}
          href={match[5]}
          target="_blank"
          rel="noopener noreferrer"
          className="text-brand-600 underline hover:text-brand-800"
        >
          {match[4]}
        </a>
      );
    } else if (match[6]) {
      // Bare URL: hide raw URL text and render as clean citation badge
      const bareUrl = match[6];
      const targetSource = sources.find((s) => s.url === bareUrl);
      const label = targetSource ? targetSource.index : 1;
      parts.push(
        <a
          key={`url-${match.index}`}
          href={bareUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="mx-0.5 inline-flex h-4 min-w-4 items-center justify-center rounded bg-brand-100 px-1 align-super text-[10px] font-bold text-brand-700 no-underline transition-colors hover:bg-brand-200"
          title={bareUrl}
        >
          {label}
        </a>
      );
    }

    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }

  return parts.length > 0 ? parts : text;
}

function SignalItemContent({ item }: { item: AccountSignal }) {
  const { bodyText, sources } = parseSignalItem(item);

  return (
    <div className="min-w-0 px-3 py-2">
      {bodyText ? (
        <p className="text-xs leading-snug text-gray-700 break-words [overflow-wrap:anywhere]">
          {renderFormattedBody(bodyText, sources)}
        </p>
      ) : (
        <p className="text-xs text-gray-400">No description.</p>
      )}

      {/* Bottom source row hidden per user request
      {sources.length > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-1 border-t border-gray-100 pt-1.5 text-xs text-gray-500">
          <span className="font-medium text-gray-600">
            {sources.length === 1 ? 'Source:' : 'Sources:'}
          </span>
          {sources.map((src, idx) => (
            <span key={src.url || idx} className="inline-flex items-center">
              <a
                href={src.url}
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-brand-600 underline hover:text-brand-800 focus:outline-hidden focus:ring-1 focus:ring-brand-500"
                title={src.title || src.url}
              >
                {idx + 1}
              </a>
              {idx < sources.length - 1 && (
                <span className="mr-1 text-gray-400">,</span>
              )}
            </span>
          ))}
        </div>
      )}
      */}
    </div>
  );
}
