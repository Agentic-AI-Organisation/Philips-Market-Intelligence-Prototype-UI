import { Image as ImageIcon, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { ApiError } from '~/api/client';
import {
  canManageCustomAccount,
  customAccountsApi,
  type CustomAccountInput,
} from '~/api/customAccounts';
import { myAccountsApi, type MyAccountsSourceItem } from '~/api/myAccounts';
import { AccountLogo } from '~/components/AccountLogo';
import { ConfirmDialog } from '~/components/admin/ConfirmDialog';
import { toast } from '~/components/admin/toast';
import { signalGenerationTracker } from '~/components/columns/signalGenerationTracker';
import { Pagination } from '~/components/pagination/Pagination';
import { useIsSchedulingAdmin } from '~/utils/adminRole';

const PAGE_SIZE = 20;
const SEARCH_DEBOUNCE_MS = 300;
const EXIT_MS = 150;
const LOGO_MAX_BYTES = 5 * 1024 * 1024;
const LOGO_EXTENSIONS = ['png', 'jpg', 'jpeg'];

type View = { kind: 'browse' } | { kind: 'form'; editing: MyAccountsSourceItem | null };

/**
 * "Custom accounts" flow for the Accounts page's Add-accounts menu: browse
 * every custom account any user has added (and add one to your own view —
 * reuses myAccountsApi's "additional" source, same mechanism as the
 * Philips-accounts picker), plus add/edit/delete a custom account outright.
 * Edit/delete are only offered when canManageCustomAccount allows it
 * (creator or admin).
 */
export function CustomAccountsDialog({
  open,
  onClose,
  onAdded,
}: {
  open: boolean;
  onClose: () => void;
  onAdded: () => void;
}) {
  const isAdmin = useIsSchedulingAdmin();
  const [view, setView] = useState<View>({ kind: 'browse' });
  useEffect(() => {
    if (open) setView({ kind: 'browse' });
  }, [open]);

  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  useEffect(() => {
    const id = setTimeout(() => setDebouncedQuery(query.trim()), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(id);
  }, [query]);

  const [page, setPage] = useState(1);
  useEffect(() => {
    setPage(1);
  }, [debouncedQuery, open]);

  const [items, setItems] = useState<MyAccountsSourceItem[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  useEffect(() => {
    if (open) setSelected(new Set());
  }, [open]);

  // Bumped by every load() call so a late-arriving response from an
  // already-superseded request (e.g. a fast search retype, or switching back
  // from the form view) can never overwrite a newer one just because it
  // happened to resolve later — see AddAccountsDialog.tsx's loadRequestRef
  // for the bug this guards against.
  const loadRequestRef = useRef(0);

  const load = useCallback(() => {
    const requestId = ++loadRequestRef.current;
    setLoading(true);
    setLoadError(null);
    myAccountsApi
      .listSource('additional', {
        search: debouncedQuery || undefined,
        limit: PAGE_SIZE,
        offset: (page - 1) * PAGE_SIZE,
      })
      .then((p) => {
        if (requestId !== loadRequestRef.current) return;
        setItems(p.items);
        setTotal(p.total);
      })
      .catch((err) => {
        if (requestId !== loadRequestRef.current) return;
        setLoadError(err instanceof Error ? err.message : 'Failed to load accounts');
      })
      .finally(() => {
        if (requestId === loadRequestRef.current) setLoading(false);
      });
  }, [debouncedQuery, page]);

  useEffect(() => {
    if (!open || view.kind !== 'browse') return;
    load();
  }, [open, view.kind, load]);

  const [deleting, setDeleting] = useState<MyAccountsSourceItem | null>(null);
  const [deletingBusy, setDeletingBusy] = useState(false);

  async function confirmDelete() {
    if (!deleting) return;
    setDeletingBusy(true);
    try {
      await customAccountsApi.delete(deleting.account_id);
      toast.success(`Deleted "${deleting.hospital_name}"`);
      setDeleting(null);
      load();
      onAdded();
    } catch (err) {
      toast.error("Couldn't delete this account", {
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setDeletingBusy(false);
    }
  }

  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const rangeStart = total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const rangeEnd = Math.min(page * PAGE_SIZE, total);

  const selectableItems = items.filter((i) => !i.already_in_view);
  const allSelected =
    selectableItems.length > 0 &&
    selectableItems.every((i) => selected.has(i.account_id));

  function toggle(accountId: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(accountId)) next.delete(accountId);
      else next.add(accountId);
      return next;
    });
  }

  function toggleAll() {
    setSelected((prev) => {
      const next = new Set(prev);
      if (allSelected) selectableItems.forEach((i) => next.delete(i.account_id));
      else selectableItems.forEach((i) => next.add(i.account_id));
      return next;
    });
  }

  const [submitting, setSubmitting] = useState(false);
  async function submitAdd() {
    setSubmitting(true);
    try {
      await myAccountsApi.add(Array.from(selected), 'additional');
      toast.success(selected.size === 1 ? 'Added 1 account' : `Added ${selected.size} accounts`);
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

  // Centered-dialog chrome — same portal/animation convention as AddAccountsDialog.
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

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[700] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Custom accounts"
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
          <h2 className="text-base font-semibold text-gray-900">
            {view.kind === 'form'
              ? view.editing
                ? 'Edit custom account'
                : 'Add custom account'
              : 'Custom accounts'}
          </h2>
          <button
            type="button"
            onClick={requestClose}
            aria-label="Close"
            className="rounded-lg p-1.5 text-gray-400 outline-hidden hover:bg-gray-100 hover:text-gray-600"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        {view.kind === 'form' ? (
          <CustomAccountForm
            editing={view.editing}
            onCancel={() => setView({ kind: 'browse' })}
            onSaved={() => {
              setView({ kind: 'browse' });
              onAdded();
            }}
          />
        ) : (
          <>
            <div className="flex shrink-0 items-center gap-3 border-b border-gray-100 px-5 py-3">
              <div className="relative min-w-0 flex-1">
                <Search
                  size={16}
                  aria-hidden="true"
                  className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-gray-400"
                />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search by name…"
                  aria-label="Search custom accounts"
                  className="h-9 w-full rounded-lg border border-gray-300 bg-white pr-3 pl-9 text-sm text-gray-900 outline-hidden placeholder:text-gray-400 focus:border-brand-500"
                />
              </div>
              <button
                type="button"
                onClick={() => setView({ kind: 'form', editing: null })}
                className="flex h-9 shrink-0 items-center gap-1.5 rounded-lg bg-brand-600 px-3 text-sm font-medium text-white hover:bg-brand-700"
              >
                <Plus size={14} aria-hidden="true" />
                Add custom account
              </button>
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
                    ? 'No custom accounts match your search.'
                    : 'No custom accounts yet — add the first one.'}
                </p>
              )}

              {!loading && items.length > 0 && (
                <table className="w-full text-left text-sm">
                  <thead className="sticky top-0 z-10 bg-gray-50 text-xs font-semibold text-gray-500">
                    <tr>
                      <th className="w-10 px-5 py-2.5">
                        <input
                          type="checkbox"
                          checked={allSelected}
                          onChange={toggleAll}
                          aria-label="Select all loaded accounts"
                          className="h-4 w-4 rounded border-gray-300 text-brand-600 focus:ring-brand-500"
                        />
                      </th>
                      <th className="px-3 py-2.5 font-semibold">Name</th>
                      <th className="px-3 py-2.5 font-semibold">Location</th>
                      <th className="px-3 py-2.5 font-semibold">Added by</th>
                      <th className="px-5 py-2.5 text-right font-normal text-gray-400">
                        {total} account{total === 1 ? '' : 's'}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {items.map((item) => {
                      const checked = item.already_in_view || selected.has(item.account_id);
                      const canManage = canManageCustomAccount(
                        { is_owner: Boolean(item.is_owner) },
                        isAdmin
                      );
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
                                  ? `${item.hospital_name} is already in your view`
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
                            {[item.location?.city, item.location?.country]
                              .filter(Boolean)
                              .join(', ') || '—'}
                          </td>
                          <td className="px-3 py-2.5 align-middle whitespace-nowrap text-gray-500">
                            {item.is_owner ? 'You' : (item.created_by ?? '—')}
                          </td>
                          <td className="px-5 py-2.5 text-right whitespace-nowrap">
                            {canManage ? (
                              <span className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => setView({ kind: 'form', editing: item })}
                                  aria-label={`Edit ${item.hospital_name}`}
                                  className="rounded-lg p-1.5 text-gray-500 hover:bg-gray-100 hover:text-gray-700"
                                >
                                  <Pencil size={14} />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setDeleting(item)}
                                  aria-label={`Delete ${item.hospital_name}`}
                                  className="rounded-lg p-1.5 text-gray-500 hover:bg-red-50 hover:text-red-700"
                                >
                                  <Trash2 size={14} />
                                </button>
                              </span>
                            ) : (
                              item.already_in_view && (
                                <span className="text-xs font-medium text-gray-400">Already added</span>
                              )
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
                page={page}
                totalPages={pageCount}
                total={total}
                rangeStart={rangeStart}
                rangeEnd={rangeEnd}
                noun="accounts"
                busy={loading}
                onPageChange={(p) => setPage(Math.min(pageCount, Math.max(1, p)))}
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
                disabled={submitting || selected.size === 0}
                onClick={() => void submitAdd()}
                className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-50"
              >
                {submitting
                  ? 'Adding…'
                  : selected.size === 0
                    ? 'Add to my view'
                    : `Add ${selected.size} account${selected.size === 1 ? '' : 's'}`}
              </button>
            </div>
          </>
        )}
      </div>

      <ConfirmDialog
        open={deleting !== null}
        busy={deletingBusy}
        title={`Delete "${deleting?.hospital_name ?? ''}"?`}
        confirmLabel="Delete"
        onCancel={() => setDeleting(null)}
        onConfirm={() => void confirmDelete()}
      >
        <p>
          This removes it from every user&apos;s Accounts table who added it.
          This can&apos;t be undone.
        </p>
      </ConfirmDialog>
    </div>,
    document.body
  );
}

function CustomAccountForm({
  editing,
  onCancel,
  onSaved,
}: {
  editing: MyAccountsSourceItem | null;
  onCancel: () => void;
  onSaved: () => void;
}) {
  const [name, setName] = useState(editing?.hospital_name ?? '');
  const [city, setCity] = useState(editing?.location?.city ?? '');
  const [country, setCountry] = useState(editing?.location?.country ?? '');
  const [website, setWebsite] = useState(editing?.website ?? '');
  // The browse-list row doesn't carry market (only the full create/update
  // response does), so on edit this starts blank — left blank, it's simply
  // not sent (see handleSubmit), never clearing whatever's already stored.
  const [market, setMarket] = useState('');
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [logoPreviewUrl, setLogoPreviewUrl] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [showErrors, setShowErrors] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  const nameMissing = !name.trim();

  useEffect(
    () => () => {
      if (logoPreviewUrl) URL.revokeObjectURL(logoPreviewUrl);
    },
    [logoPreviewUrl]
  );

  function pickFile(file: File | null | undefined) {
    if (!file) return;
    const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
    if (!LOGO_EXTENSIONS.includes(ext)) {
      setServerError('Logo must be a PNG or JPEG image.');
      return;
    }
    if (file.size > LOGO_MAX_BYTES) {
      setServerError('Logo must be 5 MB or smaller.');
      return;
    }
    setServerError(null);
    setLogoFile(file);
    setLogoPreviewUrl(URL.createObjectURL(file));
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setShowErrors(true);
    if (nameMissing) return;
    setSubmitting(true);
    setServerError(null);
    try {
      const input: CustomAccountInput = {
        name: name.trim(),
        city: city.trim() || null,
        country: country.trim() || null,
        website: website.trim() || null,
      };
      if (!editing || market.trim()) {
        input.market = market.trim() || null;
      }
      if (logoFile) input.logo = logoFile;

      if (editing) {
        await customAccountsApi.update(editing.account_id, input);
        toast.success('Custom account updated');
      } else {
        const created = await customAccountsApi.create(input);
        signalGenerationTracker.trackGroup(created.job_ids, input.name);
        toast.success(`Added "${input.name}"`, {
          description: 'It’s now in your Accounts table.',
        });
      }
      onSaved();
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setServerError(
          err.message || 'An account with this name or website already exists.'
        );
      } else if (err instanceof ApiError && err.status === 403) {
        setServerError(
          'Only the person who added this account, or an administrator, can change it.'
        );
      } else if (err instanceof ApiError && err.status === 404) {
        toast.error('This custom account no longer exists');
        onSaved();
      } else if (err instanceof ApiError && err.status === 0) {
        setServerError("Couldn't reach the server. Try again.");
      } else {
        setServerError(
          err instanceof Error && err.message ? err.message : 'Something went wrong.'
        );
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="flex min-h-0 flex-1 flex-col">
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-5">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="custom-account-name" className="text-sm font-medium text-gray-700">
            Name
          </label>
          <input
            id="custom-account-name"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setServerError(null);
            }}
            aria-invalid={(showErrors && nameMissing) || undefined}
            className={`h-9 rounded-lg border bg-white px-3 text-sm text-gray-900 outline-hidden placeholder:text-gray-400 focus:border-brand-500 ${
              showErrors && nameMissing ? 'border-red-400' : 'border-gray-300'
            }`}
          />
          {showErrors && nameMissing && (
            <p className="text-xs text-red-600">Give the account a name.</p>
          )}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="custom-account-city" className="text-sm font-medium text-gray-700">
              City
            </label>
            <input
              id="custom-account-city"
              value={city}
              onChange={(e) => setCity(e.target.value)}
              className="h-9 rounded-lg border border-gray-300 bg-white px-3 text-sm text-gray-900 outline-hidden focus:border-brand-500"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="custom-account-country" className="text-sm font-medium text-gray-700">
              Country
            </label>
            <input
              id="custom-account-country"
              value={country}
              onChange={(e) => setCountry(e.target.value)}
              className="h-9 rounded-lg border border-gray-300 bg-white px-3 text-sm text-gray-900 outline-hidden focus:border-brand-500"
            />
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="custom-account-website" className="text-sm font-medium text-gray-700">
            Website
          </label>
          <input
            id="custom-account-website"
            value={website}
            onChange={(e) => {
              setWebsite(e.target.value);
              setServerError(null);
            }}
            placeholder="https://…"
            className="h-9 rounded-lg border border-gray-300 bg-white px-3 text-sm text-gray-900 outline-hidden focus:border-brand-500"
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="custom-account-market" className="text-sm font-medium text-gray-700">
            Market
          </label>
          <input
            id="custom-account-market"
            value={market}
            onChange={(e) => setMarket(e.target.value)}
            className="h-9 rounded-lg border border-gray-300 bg-white px-3 text-sm text-gray-900 outline-hidden focus:border-brand-500"
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-medium text-gray-700">Logo</span>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              pickFile(e.dataTransfer.files[0]);
            }}
            className={`flex items-center gap-3 rounded-lg border border-dashed p-3 text-left text-sm outline-hidden ${
              dragging ? 'border-brand-500 bg-brand-50' : 'border-gray-300 hover:bg-gray-50'
            }`}
          >
            {logoPreviewUrl ? (
              <img src={logoPreviewUrl} alt="" className="h-10 w-10 rounded object-cover" />
            ) : editing?.has_logo ? (
              <AccountLogo
                accountId={editing.account_id}
                name={editing.hospital_name}
                hasLogo
                size={40}
              />
            ) : (
              <span className="flex h-10 w-10 items-center justify-center rounded bg-gray-100 text-gray-400">
                <ImageIcon size={18} aria-hidden="true" />
              </span>
            )}
            <span className="text-gray-600">
              {logoFile ? logoFile.name : 'Click or drop a PNG/JPEG to set a logo'}
            </span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".png,.jpg,.jpeg,image/png,image/jpeg"
            className="hidden"
            onChange={(e) => pickFile(e.target.files?.[0])}
          />
        </div>

        {serverError && (
          <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            {serverError}
          </p>
        )}
      </div>

      <div className="flex shrink-0 justify-end gap-2 border-t border-gray-100 px-5 py-4">
        <button
          type="button"
          onClick={onCancel}
          className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-600 hover:bg-gray-50"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={submitting}
          className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-50"
        >
          {submitting ? 'Saving…' : editing ? 'Save changes' : 'Add custom account'}
        </button>
      </div>
    </form>
  );
}
