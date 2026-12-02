import { Building2, ChevronDown, FolderOpen, Info, Loader2, Search, Upload } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import {
  documentsApi,
  type AccountDocument,
  type DocumentUpdateInput,
  type DocumentUploadInput,
} from '~/api/documents';
import { ConfirmDialog } from '~/components/admin/ConfirmDialog';
import { toast } from '~/components/admin/toast';

import { DocumentFormSheet, Note } from './DocumentFormSheet';
import { DocumentsTable, type SortKey, type SortState, type TableVariant } from './DocumentsTable';
import { SMART_COLUMNS_REFRESHED_EVENT } from './events';
import { downloadDocument } from './openFile';


const POLL_MS = 1500;

function errorMessage(error: unknown): string {
  if (error && typeof error === 'object' && 'response' in error) {
    const detail = (error as { response?: { data?: { detail?: unknown } } }).response?.data?.detail;
    if (typeof detail === 'string') return detail;
    if (Array.isArray(detail) && detail[0]?.msg) return String(detail[0].msg);
  }
  return error instanceof Error ? error.message : 'Something went wrong.';
}

// ---------------------------------------------------------------------------
// Data: list + polling while something is processing
// ---------------------------------------------------------------------------

function useDocumentList(load: () => Promise<AccountDocument[]>) {
  const [docs, setDocs] = useState<AccountDocument[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const loadRef = useRef(load);
  loadRef.current = load;

  const reload = useCallback(() => {
    return loadRef
      .current()
      .then((rows) => {
        setDocs(rows);
        setError(null);
      })
      .catch((e) => setError(errorMessage(e)));
  }, []);

  useEffect(() => {
    setDocs(null);
    void reload();
  }, [load, reload]);

  const processing = docs?.some((d) => d.status === 'processing') ?? false;
  useEffect(() => {
    if (!processing) return;
    const timer = window.setTimeout(() => void reload(), POLL_MS);
    return () => window.clearTimeout(timer);
  }, [processing, docs, reload]);

  useEffect(() => {
    const onRefresh = () => void reload();
    window.addEventListener(SMART_COLUMNS_REFRESHED_EVENT, onRefresh);
    return () => window.removeEventListener(SMART_COLUMNS_REFRESHED_EVENT, onRefresh);
  }, [reload]);

  return { docs, setDocs, error, reload };
}

// ---------------------------------------------------------------------------
// Filtering / sorting
// ---------------------------------------------------------------------------

type VisibilityFilter = 'all' | 'private' | 'public';
type FeatureFilter = 'all' | 'chat' | 'smart_columns' | 'none';
type OwnerFilter = 'all' | 'me' | 'others';

interface Filters {
  query: string;
  visibility: VisibilityFilter;
  feature: FeatureFilter;
  owner: OwnerFilter;
}

const NO_FILTERS: Filters = { query: '', visibility: 'all', feature: 'all', owner: 'all' };

function applyFilters(docs: AccountDocument[], f: Filters, sort: SortState): AccountDocument[] {
  const q = f.query.trim().toLowerCase();
  const rows = docs.filter((d) => {
    if (q && !`${d.name} ${d.file_name} ${d.instructions ?? ''}`.toLowerCase().includes(q)) return false;
    if (f.visibility !== 'all' && d.visibility !== f.visibility) return false;
    if (f.feature === 'none' && d.use_in.length > 0) return false;
    if (f.feature !== 'all' && f.feature !== 'none' && !d.use_in.includes(f.feature)) return false;
    if (f.owner === 'me' && !d.is_owner) return false;
    if (f.owner === 'others' && d.is_owner) return false;
    return true;
  });
  const dir = sort.dir === 'asc' ? 1 : -1;
  return rows.sort((a, b) =>
    sort.key === 'name'
      ? a.name.localeCompare(b.name) * dir
      : (a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : 0) * dir
  );
}

function useSort() {
  const [sort, setSort] = useState<SortState>({ key: 'created_at', dir: 'desc' });
  const onSort = (key: SortKey) =>
    setSort((s) =>
      s.key === key
        ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' }
        : { key, dir: key === 'name' ? 'asc' : 'desc' }
    );
  return { sort, onSort };
}

// ---------------------------------------------------------------------------
// Shared actions: upload / edit / delete / toggle
// ---------------------------------------------------------------------------

function useDocumentActions(
  list: ReturnType<typeof useDocumentList>,
  upload: (input: DocumentUploadInput) => Promise<AccountDocument>
) {
  const { setDocs, reload } = list;
  const [form, setForm] = useState<{ key: number; doc: AccountDocument | null } | null>(null);
  const [deleting, setDeleting] = useState<AccountDocument | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const openUpload = () => setForm({ key: Date.now(), doc: null });
  const openEdit = (doc: AccountDocument) => setForm({ key: Date.now(), doc });

  const onUpload = async (input: DocumentUploadInput, options?: { silent?: boolean }) => {
    try {
      const created = await upload(input);
      setDocs((prev) => [created, ...(prev ?? [])]);
      if (options?.silent) return;
      toast.success('Document uploaded', {
        description: `“${created.name}” is processing and will be ready in a few seconds.`,
      });
    } catch (error) {
      throw new Error(errorMessage(error));
    }
  };

  const onSave = async (id: string, patch: DocumentUpdateInput) => {
    try {
      const updated = await documentsApi.update(id, patch);
      setDocs((prev) => prev?.map((d) => (d.id === id ? updated : d)) ?? prev);
      toast.success('Changes saved', {
        description: updated.use_in.includes('smart_columns')
          ? 'Chat uses the changes right away. Smart columns pick them up at their next refresh.'
          : undefined,
      });
    } catch (error) {
      throw new Error(errorMessage(error));
    }
  };

  const confirmDelete = async () => {
    if (!deleting) return;
    setDeleteBusy(true);
    try {
      await documentsApi.remove(deleting.id);
      setDocs((prev) => prev?.filter((d) => d.id !== deleting.id) ?? prev);
      toast.success('Document deleted', { description: `“${deleting.name}” was deleted.` });
      setDeleting(null);
    } catch (error) {
      toast.error("Couldn't delete the document", { description: errorMessage(error) });
    } finally {
      setDeleteBusy(false);
    }
  };

  const toggleForMe = async (doc: AccountDocument, enabled: boolean) => {
    setDocs((prev) => prev?.map((d) => (d.id === doc.id ? { ...d, enabled_for_me: enabled } : d)) ?? prev);
    try {
      await documentsApi.setEnabledForMe(doc.id, enabled);
      toast.success(enabled ? 'Turned on for your chats' : 'Turned off for your chats', {
        description: enabled
          ? `The assistant uses “${doc.name}” in your chats again.`
          : `The assistant no longer uses “${doc.name}” in your chats.`,
      });
    } catch (error) {
      toast.error("Couldn't change the setting", { description: errorMessage(error) });
      void reload();
    }
  };

  return {
    form,
    setForm,
    openUpload,
    openEdit,
    onUpload,
    onSave,
    deleting,
    setDeleting,
    deleteBusy,
    confirmDelete,
    toggleForMe,
  };
}

function DeleteDialog({
  actions,
}: {
  actions: ReturnType<typeof useDocumentActions>;
}) {
  const doc = actions.deleting;
  const everyone = doc?.scope === 'organization' || doc?.visibility === 'public';
  return (
    <ConfirmDialog
      open={doc !== null}
      title="Delete document"
      confirmLabel="Delete"
      busy={actions.deleteBusy}
      onCancel={() => actions.setDeleting(null)}
      onConfirm={() => void actions.confirmDelete()}
    >
      <p>
        “{doc?.name}” will be deleted{everyone ? ' for everyone' : ''}. Chats stop using it right
        away
        {doc?.use_in.includes('smart_columns') ? '; smart columns stop using it after their next refresh' : ''}.
      </p>
    </ConfirmDialog>
  );
}

// ---------------------------------------------------------------------------
// Account → Documents tab
// ---------------------------------------------------------------------------

type Segment = 'account' | 'organization';

export function AccountDocuments({
  accountId,
  accountName,
}: {
  accountId: string;
  accountName: string;
}) {
  const loadAccount = useCallback(() => documentsApi.listForAccount(accountId), [accountId]);
  const accountList = useDocumentList(loadAccount);
  const orgList = useDocumentList(documentsApi.listOrganization);
  const actions = useDocumentActions(accountList, (input) =>
    documentsApi.uploadToAccount(accountId, input)
  );
  const orgActions = useDocumentActions(orgList, documentsApi.uploadToOrganization);

  const [segment, setSegment] = useState<Segment>('account');
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const { sort, onSort } = useSort();

  const list = segment === 'account' ? accountList : orgList;
  const rows = useMemo(
    () => (list.docs ? applyFilters(list.docs, filters, sort) : null),
    [list.docs, filters, sort]
  );
  const filtered = JSON.stringify(filters) !== JSON.stringify(NO_FILTERS);
  const orgOff = orgList.docs?.filter((d) => !d.enabled_for_me).length ?? 0;

  return (
    <div className="space-y-5 rounded-2xl border border-brand-100 bg-brand-50/30 p-4 sm:p-5">
      <section className="rounded-xl border border-gray-200 bg-white">
        <header className="flex flex-wrap items-start justify-between gap-3 border-b border-gray-100 px-5 py-4 sm:flex-nowrap">
          <div>
            <h2 className="text-base font-semibold text-gray-900">Documents</h2>
            <p className="mt-0.5 text-sm text-gray-500">
              Files the AI assistant and your smart columns can use for {accountName}.
            </p>
          </div>
          <button
            type="button"
            onClick={actions.openUpload}
            className="flex shrink-0 items-center gap-2 rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700"
          >
            <Upload size={16} />
            Upload document
          </button>
        </header>

        <div className="flex flex-wrap items-center gap-3 px-5 pt-4">
          <div role="tablist" aria-label="Document level" className="flex rounded-lg bg-gray-100 p-1">
            <SegmentButton
              active={segment === 'account'}
              onClick={() => {
                setSegment('account');
                setFilters(NO_FILTERS);
              }}
              count={accountList.docs?.length}
            >
              This account
            </SegmentButton>
            <SegmentButton
              active={segment === 'organization'}
              onClick={() => {
                setSegment('organization');
                setFilters(NO_FILTERS);
              }}
              count={orgList.docs?.length}
            >
              Organization
            </SegmentButton>
          </div>

          <Toolbar filters={filters} onChange={setFilters} segment={segment} />
        </div>

        {segment === 'organization' && (
          <div className="px-5 pt-3">
            <Note icon={Building2} tone="brand">
              Shared by your administrators and used on every account: in chats, and in standard
              smart columns where marked. Turn one off if you don't want it in your chats
              {orgOff > 0 ? ` (${orgOff} turned off)` : ''}. To use one in your custom columns,
              download it and upload it to this account.
            </Note>
          </div>
        )}

        <div className="p-5 pt-3">
          <ListBody
            list={list}
            rows={rows}
            filtered={filtered}
            onClearFilters={() => setFilters(NO_FILTERS)}
            empty={
              segment === 'account' ? (
                <EmptyState
                  title="No documents yet"
                  text={`Upload contracts, proposals, account plans or meeting notes for ${accountName}. The AI assistant can then answer from them, and your smart columns can use them.`}
                  action={
                    <button
                      type="button"
                      onClick={actions.openUpload}
                      className="flex items-center gap-2 rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700"
                    >
                      <Upload size={16} />
                      Upload document
                    </button>
                  }
                />
              ) : (
                <EmptyState
                  title="No organization documents"
                  text="Your administrators haven't shared any documents with everyone yet."
                />
              )
            }
          >
            {(visibleRows) => (
              <DocumentsTable
                rows={visibleRows}
                variant={(segment === 'account' ? 'account' : 'organization') satisfies TableVariant}
                sort={sort}
                onSort={onSort}
                onOpen={(doc) => void downloadDocument(doc)}
                onEdit={actions.openEdit}
                onDelete={actions.setDeleting}
                onToggleForMe={(doc, enabled) => void orgActions.toggleForMe(doc, enabled)}
              />
            )}
          </ListBody>
        </div>
      </section>

      {actions.form && (
        <DocumentFormSheet
          key={actions.form.key}
          open
          scope="account"
          accountName={accountName}
          document={actions.form.doc}
          onClose={() => actions.setForm(null)}
          onUpload={actions.onUpload}
          onSave={actions.onSave}
        />
      )}
      <DeleteDialog actions={actions} />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Settings → Documents (administrators)
// ---------------------------------------------------------------------------

export function OrganizationDocumentsSettings() {
  const list = useDocumentList(documentsApi.listOrganization);
  const actions = useDocumentActions(list, documentsApi.uploadToOrganization);
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const { sort, onSort } = useSort();
  const rows = useMemo(
    () => (list.docs ? applyFilters(list.docs, filters, sort) : null),
    [list.docs, filters, sort]
  );
  const filtered = JSON.stringify(filters) !== JSON.stringify(NO_FILTERS);

  return (
    <section className="rounded-xl border border-gray-200 bg-white">
      <header className="flex flex-wrap items-start justify-between gap-3 border-b border-gray-100 px-5 py-4 sm:flex-nowrap">
        <div>
          <h2 className="text-base font-semibold text-gray-900">Organization documents</h2>
          <p className="mt-0.5 max-w-2xl text-sm text-gray-500">
            Shared with everyone and used on every account: in chats, and in standard smart
            columns where marked. Custom columns don't use organization documents. Each person can
            turn a document off for their own chats from an account's Documents tab.
          </p>
        </div>
        <button
          type="button"
          onClick={actions.openUpload}
          className="flex shrink-0 items-center gap-2 rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700"
        >
          <Upload size={16} />
          Upload document
        </button>
      </header>

      <div className="flex flex-wrap items-center gap-3 px-5 pt-4">
        <Toolbar filters={filters} onChange={setFilters} segment="organization" />
      </div>

      <div className="p-5 pt-3">
        <ListBody
          list={list}
          rows={rows}
          filtered={filtered}
          onClearFilters={() => setFilters(NO_FILTERS)}
          empty={
            <EmptyState
              title="No organization documents"
              text="Upload product catalogs, playbooks or battlecards that every account team should be able to use."
              action={
                <button
                  type="button"
                  onClick={actions.openUpload}
                  className="flex items-center gap-2 rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700"
                >
                  <Upload size={16} />
                  Upload document
                </button>
              }
            />
          }
        >
          {(visibleRows) => (
            <DocumentsTable
              rows={visibleRows}
              variant="organization-admin"
              sort={sort}
              onSort={onSort}
              onOpen={(doc) => void downloadDocument(doc)}
              onEdit={actions.openEdit}
              onDelete={actions.setDeleting}
            />
          )}
        </ListBody>
      </div>

      {actions.form && (
        <DocumentFormSheet
          key={actions.form.key}
          open
          scope="organization"
          document={actions.form.doc}
          onClose={() => actions.setForm(null)}
          onUpload={actions.onUpload}
          onSave={actions.onSave}
        />
      )}
      <DeleteDialog actions={actions} />
    </section>
  );
}

// ---------------------------------------------------------------------------
// Small pieces
// ---------------------------------------------------------------------------

function SegmentButton({
  active,
  onClick,
  count,
  children,
}: {
  active: boolean;
  onClick: () => void;
  count?: number;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
        active ? 'bg-white text-gray-900 shadow-xs' : 'text-gray-500 hover:text-gray-800'
      }`}
    >
      {children}
      {count !== undefined && (
        <span
          className={`rounded-full px-1.5 text-[11px] font-semibold ${
            active ? 'bg-brand-100 text-brand-700' : 'bg-gray-200 text-gray-600'
          }`}
        >
          {count}
        </span>
      )}
    </button>
  );
}

function Toolbar({
  filters,
  onChange,
  segment,
}: {
  filters: Filters;
  onChange: (f: Filters) => void;
  segment: Segment;
}) {
  return (
    <div className="ml-auto flex flex-wrap items-center gap-2">
      <label className="relative">
        <span className="sr-only">Search documents</span>
        <Search size={15} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
        <input
          value={filters.query}
          onChange={(e) => onChange({ ...filters, query: e.target.value })}
          placeholder="Search documents"
          className="w-52 rounded-lg border border-gray-200 py-1.5 pl-8 pr-3 text-sm focus:border-brand-500 focus:outline-hidden focus:ring-2 focus:ring-brand-500/15"
        />
      </label>
      {segment === 'account' && (
        <FilterSelect
          label="Visibility"
          value={filters.visibility}
          onChange={(v) => onChange({ ...filters, visibility: v as VisibilityFilter })}
          options={[
            ['all', 'Any visibility'],
            ['private', 'Private'],
            ['public', 'Public'],
          ]}
        />
      )}
      <FilterSelect
        label="Used in"
        value={filters.feature}
        onChange={(v) => onChange({ ...filters, feature: v as FeatureFilter })}
        options={[
          ['all', 'Any feature'],
          ['chat', 'Chat'],
          ['smart_columns', 'Smart columns'],
          ['none', 'Not used by AI'],
        ]}
      />
      {segment === 'account' && (
        <FilterSelect
          label="Uploaded by"
          value={filters.owner}
          onChange={(v) => onChange({ ...filters, owner: v as OwnerFilter })}
          options={[
            ['all', 'Anyone'],
            ['me', 'Me'],
            ['others', 'Others'],
          ]}
        />
      )}
    </div>
  );
}

function FilterSelect({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: [string, string][];
}) {
  return (
    <label className="relative">
      <span className="sr-only">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={`cursor-pointer appearance-none rounded-lg border py-1.5 pl-3 pr-8 text-sm focus:border-brand-500 focus:outline-hidden focus:ring-2 focus:ring-brand-500/15 ${
          value === 'all' ? 'border-gray-200 text-gray-700' : 'border-brand-300 bg-brand-50 text-brand-800'
        }`}
      >
        {options.map(([v, text]) => (
          <option key={v} value={v}>
            {text}
          </option>
        ))}
      </select>
      <ChevronDown size={14} className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
    </label>
  );
}

function ListBody({
  list,
  rows,
  filtered,
  onClearFilters,
  empty,
  children,
}: {
  list: ReturnType<typeof useDocumentList>;
  rows: AccountDocument[] | null;
  filtered: boolean;
  onClearFilters: () => void;
  empty: ReactNode;
  children: (rows: AccountDocument[]) => ReactNode;
}) {
  if (list.error && !list.docs) {
    return (
      <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
        Couldn't load documents: {list.error}{' '}
        <button type="button" onClick={() => void list.reload()} className="font-medium underline">
          Try again
        </button>
      </div>
    );
  }
  if (!rows) {
    return (
      <div className="flex items-center justify-center gap-2 py-14 text-sm text-gray-500">
        <Loader2 size={16} className="animate-spin text-brand-600" />
        Loading documents…
      </div>
    );
  }
  if (list.docs?.length === 0) return <>{empty}</>;
  if (rows.length === 0) {
    return (
      <div className="flex flex-col items-center gap-2 py-12 text-center text-sm text-gray-500">
        <Info size={18} className="text-gray-400" />
        No documents match {filtered ? 'these filters' : 'your search'}.
        <button type="button" onClick={onClearFilters} className="font-medium text-brand-700 hover:underline">
          Clear filters
        </button>
      </div>
    );
  }
  return <>{children(rows)}</>;
}

function EmptyState({ title, text, action }: { title: string; text: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-gray-200 px-6 py-14 text-center">
      <span className="flex h-11 w-11 items-center justify-center rounded-full bg-brand-50 text-brand-600">
        <FolderOpen size={20} />
      </span>
      <h3 className="text-sm font-semibold text-gray-900">{title}</h3>
      <p className="max-w-md text-sm text-gray-500">{text}</p>
      {action}
    </div>
  );
}
