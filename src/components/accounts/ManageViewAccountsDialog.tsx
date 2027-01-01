import { Search, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { accountViewsApi } from '~/api/accountViews';
import { type AccountSource } from '~/api/myAccounts';
import { AccountLogo } from '~/components/AccountLogo';
import { WebsiteLink } from '~/components/WebsiteLink';
import { AllSourcesFilter } from '~/components/accounts/AllSourcesFilter';
import { toast } from '~/components/admin/toast';
import { signalGenerationTracker } from '~/components/columns/signalGenerationTracker';
import { Pagination } from '~/components/pagination/Pagination';
import { useIsSchedulingAdmin } from '~/utils/adminRole';

const PAGE_SIZE = 20;
const SEARCH_DEBOUNCE_MS = 300;
const EXIT_MS = 150;

interface PickerItem {
  account_id: string;
  hospital_name: string;
  has_logo?: boolean;
  location?: { city?: string | null; country?: string | null } | null;
  website?: string | null;
  already_in_view: boolean;
}

function locationText(item: PickerItem): string {
  return [item.location?.city, item.location?.country].filter(Boolean).join(', ');
}

/**
 * "Manage accounts in this view" picker — one merged list of every account
 * (no territory/all/custom tabs), narrowed by the same "All Sources" filter
 * the main Accounts page uses. Add-only: an already-in-view row is
 * pre-checked and disabled, same convention as AddAccountsDialog —
 * removing stays exclusively on the Accounts page's own "Remove from view"
 * action.
 */
export function ManageViewAccountsDialog({
  open,
  viewId,
  viewName,
  onClose,
  onAdded,
}: {
  open: boolean;
  viewId: string | null;
  viewName: string;
  onClose: () => void;
  onAdded: () => void;
}) {
  const isAdmin = useIsSchedulingAdmin();

  const [sourceFilter, setSourceFilter] = useState<AccountSource | null>(null);
  useEffect(() => {
    if (open) setSourceFilter(null);
  }, [open]);

  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  useEffect(() => {
    const id = setTimeout(() => setDebouncedQuery(query.trim()), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(id);
  }, [query]);
  useEffect(() => {
    setQuery('');
    setDebouncedQuery('');
  }, [sourceFilter, open]);

  const [pickerPage, setPickerPage] = useState(1);
  useEffect(() => {
    setPickerPage(1);
  }, [sourceFilter, debouncedQuery, open]);

  const [items, setItems] = useState<PickerItem[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  // Same sequence-guard pattern as AddAccountsDialog.tsx.
  const loadRequestRef = useRef(0);

  const load = useCallback(() => {
    if (!viewId) return;
    const requestId = ++loadRequestRef.current;
    setLoading(true);
    setLoadError(null);
    accountViewsApi
      .listViewSource(viewId, {
        source: sourceFilter ?? undefined,
        search: debouncedQuery || undefined,
        limit: PAGE_SIZE,
        offset: (pickerPage - 1) * PAGE_SIZE,
      })
      .then((page) => {
        if (requestId !== loadRequestRef.current) return;
        setItems(page.items);
        setTotal(page.total);
      })
      .catch((err) => {
        if (requestId !== loadRequestRef.current) return;
        setLoadError(err instanceof Error ? err.message : 'Failed to load accounts');
      })
      .finally(() => {
        if (requestId === loadRequestRef.current) setLoading(false);
      });
  }, [viewId, sourceFilter, debouncedQuery, pickerPage]);

  useEffect(() => {
    if (!open) return;
    load();
  }, [open, load]);

  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const rangeStart = total === 0 ? 0 : (pickerPage - 1) * PAGE_SIZE + 1;
  const rangeEnd = Math.min(pickerPage * PAGE_SIZE, total);

  const [selected, setSelected] = useState<Set<string>>(new Set());
  useEffect(() => {
    if (open) setSelected(new Set());
  }, [open]);

  const selectableItems = items.filter((i) => !i.already_in_view);
  const allLoadedSelected =
    selectableItems.length > 0 && selectableItems.every((i) => selected.has(i.account_id));

  function toggle(accountId: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(accountId)) next.delete(accountId);
      else next.add(accountId);
      return next;
    });
  }

  function toggleAllLoaded() {
    setSelected((prev) => {
      const next = new Set(prev);
      if (allLoadedSelected) {
        selectableItems.forEach((i) => next.delete(i.account_id));
      } else {
        selectableItems.forEach((i) => next.add(i.account_id));
      }
      return next;
    });
  }

  const totalSelected = selected.size;
  const [submitting, setSubmitting] = useState(false);

  async function submit() {
    if (!viewId || totalSelected === 0) return;
    setSubmitting(true);
    try {
      const { job_ids } = await accountViewsApi.addAccountsToView(viewId, Array.from(selected));
      // Personal signals already visible in this view start generating for
      // the new accounts — show their progress like any other refresh.
      signalGenerationTracker.trackGroup(
        job_ids,
        totalSelected === 1 ? '1 new account' : `${totalSelected} new accounts`
      );
      toast.success(totalSelected === 1 ? 'Added 1 account' : `Added ${totalSelected} accounts`);
      onAdded();
      requestClose();
    } catch (err) {
      toast.error("Couldn't add these accounts", {
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setSubmitting(false);
    }
  }

  // Same centered-dialog chrome as AddAccountsDialog.tsx.
  const [leaving, setLeaving] = useState(false);
  const leavingRef = useRef(false);
  const wasOpenRef = useRef(open);
  if (open && !wasOpenRef.current) {
    leavingRef.current = false;
    setLeaving(false);
  }
  wasOpenRef.current = open;
  const timeoutRef = useRef<number | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const requestClose = useCallback(() => {
    if (leavingRef.current) return;
    leavingRef.current = true;
    setLeaving(true);
    if (timeoutRef.current !== null) window.clearTimeout(timeoutRef.current);
    timeoutRef.current = window.setTimeout(() => onCloseRef.current(), EXIT_MS);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') requestClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, requestClose]);

  useEffect(
    () => () => {
      if (timeoutRef.current !== null) window.clearTimeout(timeoutRef.current);
    },
    []
  );

  if (!open || !viewId || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[700] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Manage accounts in ${viewName}`}
    >
      <div
        className={`absolute inset-0 bg-gray-900/40 ${leaving ? 'overlay-exit' : 'overlay-enter'}`}
        onClick={requestClose}
        aria-hidden="true"
      />
      <div
        className={`relative flex h-[min(700px,80vh)] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-gray-200 bg-white shadow-xl ${
          leaving ? 'dialog-exit' : 'dialog-enter'
        }`}
      >
        <div className="flex shrink-0 items-center justify-between border-b border-gray-200 px-5 py-4">
          <div className="min-w-0">
            <h2 className="truncate text-base font-semibold text-gray-900">
              Manage accounts
            </h2>
            <p className="truncate text-xs text-gray-500">{viewName}</p>
          </div>
          <button
            type="button"
            onClick={requestClose}
            aria-label="Close"
            className="rounded-lg p-1.5 text-gray-400 outline-hidden hover:bg-gray-100 hover:text-gray-600"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <div className="flex shrink-0 items-center gap-2 border-b border-gray-100 px-5 py-3">
          <div className="relative flex-1">
            <Search
              size={16}
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-gray-400"
            />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search company name…"
              aria-label="Search company name"
              className="h-9 w-full rounded-lg border border-gray-300 bg-white pr-3 pl-9 text-sm text-gray-900 outline-hidden placeholder:text-gray-400 focus:border-brand-500"
            />
          </div>
          <AllSourcesFilter value={sourceFilter} isAdmin={isAdmin} onChange={setSourceFilter} />
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto">
          {loading && (
            <div className="flex flex-col gap-3 p-5">
              {Array.from({ length: 8 }).map((_, i) => (
                <div key={i} className="h-10 animate-pulse rounded bg-gray-100" />
              ))}
            </div>
          )}

          {!loading && loadError && (
            <p role="alert" className="m-5 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
              {loadError}
            </p>
          )}

          {!loading && !loadError && items.length === 0 && (
            <p className="m-5 rounded-lg border border-dashed border-gray-200 p-4 text-sm text-gray-500">
              {debouncedQuery
                ? 'No accounts match your search.'
                : 'No accounts in this source.'}
            </p>
          )}

          {!loading && items.length > 0 && (
            <table className="w-full text-left text-sm">
              <thead className="sticky top-0 z-10 bg-gray-50 text-xs font-semibold text-gray-500">
                <tr>
                  <th className="w-10 px-5 py-2.5">
                    <input
                      type="checkbox"
                      checked={allLoadedSelected}
                      onChange={toggleAllLoaded}
                      aria-label="Select all loaded accounts"
                      className="h-4 w-4 rounded border-gray-300 text-brand-600 focus:ring-brand-500"
                    />
                  </th>
                  <th className="px-3 py-2.5 font-semibold">Name</th>
                  <th className="px-3 py-2.5 font-semibold">Location</th>
                  <th className="px-3 py-2.5 font-semibold">Website</th>
                  <th className="px-5 py-2.5 text-right font-normal text-gray-400">
                    {total} account{total === 1 ? '' : 's'}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {items.map((item) => {
                  const checked = item.already_in_view || selected.has(item.account_id);
                  return (
                    <tr
                      key={item.account_id}
                      className={checked ? 'bg-brand-50/60' : 'hover:bg-gray-50'}
                    >
                      <td className="px-5 py-2.5 align-middle">
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={item.already_in_view}
                          onChange={() => toggle(item.account_id)}
                          aria-label={
                            item.already_in_view
                              ? `${item.hospital_name} is already in this view`
                              : `Select ${item.hospital_name}`
                          }
                          className="h-4 w-4 rounded border-gray-300 text-brand-600 focus:ring-brand-500 disabled:opacity-60"
                        />
                      </td>
                      <td className="px-3 py-2.5 align-middle">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <AccountLogo
                            accountId={item.account_id}
                            name={item.hospital_name}
                            hasLogo={item.has_logo}
                            size={22}
                          />
                          <span className="min-w-0 truncate font-medium text-gray-900">
                            {item.hospital_name}
                          </span>
                        </div>
                      </td>
                      <td className="px-3 py-2.5 align-middle whitespace-nowrap text-gray-500">
                        {locationText(item) || '—'}
                      </td>
                      <td className="max-w-[180px] truncate px-3 py-2.5 align-middle text-gray-500">
                        <WebsiteLink website={item.website} />
                      </td>
                      <td className="px-5 py-2.5 text-right whitespace-nowrap">
                        {item.already_in_view && (
                          <span className="text-xs font-medium text-gray-400">Already added</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        {!loadError && total > 0 && (
          <Pagination
            page={pickerPage}
            totalPages={pageCount}
            total={total}
            rangeStart={rangeStart}
            rangeEnd={rangeEnd}
            noun="accounts"
            busy={loading}
            onPageChange={(p) => setPickerPage(Math.min(pageCount, Math.max(1, p)))}
          />
        )}

        <div className="flex shrink-0 justify-end gap-2 border-t border-gray-100 px-5 py-4">
          <button
            type="button"
            onClick={requestClose}
            className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-600 hover:bg-gray-50"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={submitting || totalSelected === 0}
            onClick={() => void submit()}
            className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-50"
          >
            {submitting
              ? 'Adding…'
              : totalSelected === 0
                ? 'Add accounts'
                : `Add ${totalSelected} account${totalSelected === 1 ? '' : 's'}`}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
