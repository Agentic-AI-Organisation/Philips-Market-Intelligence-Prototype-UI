import { FolderOpen, Info, Upload } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';

import { ApiError } from '~/api/client';
import { useAccountNotFoundReporter } from '~/components/account/accountAccess';
import {
  documentsApi,
  saveDocument,
  uploaderLabel,
  type Document,
} from '~/api/documents';
import { CenteredLoading } from '~/components/CenteredLoading';
import { ConfirmDialog } from '~/components/admin/ConfirmDialog';
import { toast } from '~/components/admin/toast';
import {
  FilterSelect,
  SearchInput,
} from '~/components/listControls/ListControls';
import { useIsSchedulingAdmin } from '~/utils/adminRole';

import {
  DocumentFormSheet,
  type DocumentFormContext,
  type SavedOptions,
} from './DocumentFormSheet';
import { DocumentsTable, type SortKey, type SortState } from './DocumentsTable';

const errorText = (error: unknown) =>
  error instanceof Error ? error.message : 'Something went wrong. Try again.';

// ---- Data ----------------------------------------------------------------

interface DocumentList {
  /** null while the first load is in flight. */
  docs: Document[] | null;
  error: string | null;
  reload: () => void;
  upsert: (doc: Document) => void;
  remove: (id: string) => void;
}

/** One documents list. `load` must be memoized; a new identity refetches. */
function useDocumentList(load: () => Promise<Document[]>): DocumentList {
  const [docs, setDocs] = useState<Document[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const requestId = useRef(0);
  const reportAccountNotFound = useAccountNotFoundReporter();
  const reportRef = useRef(reportAccountNotFound);
  reportRef.current = reportAccountNotFound;

  useEffect(() => {
    const id = ++requestId.current;
    setError(null);
    load()
      .then((rows) => {
        if (id === requestId.current) setDocs(rows);
      })
      .catch((err: unknown) => {
        if (id === requestId.current) {
          setDocs(null);
          // The account itself is gone: the Account page says so instead.
          if (reportRef.current(err)) return;
          setError(errorText(err));
        }
      });
  }, [load, reloadKey]);

  const reload = useCallback(() => {
    setDocs(null);
    setReloadKey((k) => k + 1);
  }, []);
  const upsert = useCallback((doc: Document) => {
    setDocs((prev) =>
      prev
        ? prev.some((d) => d.id === doc.id)
          ? prev.map((d) => (d.id === doc.id ? doc : d))
          : [doc, ...prev]
        : prev
    );
  }, []);
  const remove = useCallback((id: string) => {
    setDocs((prev) => prev?.filter((d) => d.id !== id) ?? prev);
  }, []);

  return { docs, error, reload, upsert, remove };
}

/**
 * The account list and the organization list shown as one. Loading until
 * both arrive; either failing shows the error, and Try again reloads both.
 */
function useCombinedList(
  account: DocumentList,
  organization: DocumentList
): DocumentList {
  const docs = useMemo(
    () =>
      account.docs && organization.docs
        ? [...account.docs, ...organization.docs]
        : null,
    [account.docs, organization.docs]
  );
  return {
    docs,
    error: account.error ?? organization.error,
    reload: () => {
      if (account.error || !account.docs) account.reload();
      if (organization.error || !organization.docs) organization.reload();
    },
    upsert: (doc) =>
      (doc.scope === 'organization' ? organization : account).upsert(doc),
    remove: (id) => {
      account.remove(id);
      organization.remove(id);
    },
  };
}

// ---- Filtering / sorting -------------------------------------------------

type VisibilityFilter = 'all' | 'private' | 'public' | 'organization';

/** Private / Public for account documents, Organization for admin ones. */
const visibilityOf = (d: Document): Exclude<VisibilityFilter, 'all'> =>
  d.scope === 'organization' ? 'organization' : d.visibility;
type FeatureFilter = 'all' | 'chat' | 'smart_columns';
type OwnerFilter = 'all' | 'me' | 'others';

interface Filters {
  query: string;
  visibility: VisibilityFilter;
  feature: FeatureFilter;
  owner: OwnerFilter;
}

const NO_FILTERS: Filters = {
  query: '',
  visibility: 'all',
  feature: 'all',
  owner: 'all',
};

// The API returns each list in full (no paging), so filter and sort here.
function applyFilters(
  docs: Document[],
  f: Filters,
  sort: SortState
): Document[] {
  const q = f.query.trim().toLowerCase();
  const rows = docs.filter((d) => {
    if (
      q &&
      !`${d.name} ${d.file_name} ${d.instructions ?? ''} ${uploaderLabel(d)}`
        .toLowerCase()
        .includes(q)
    )
      return false;
    if (f.visibility !== 'all' && visibilityOf(d) !== f.visibility)
      return false;
    if (f.feature !== 'all' && !d.use_in.includes(f.feature)) return false;
    if (f.owner === 'me' && !d.is_owner) return false;
    if (f.owner === 'others' && d.is_owner) return false;
    return true;
  });
  const dir = sort.dir === 'asc' ? 1 : -1;
  return rows.sort((a, b) =>
    sort.key === 'name'
      ? a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }) * dir
      : a.created_at.localeCompare(b.created_at) * dir
  );
}

function useSort() {
  const [sort, setSort] = useState<SortState>({
    key: 'created_at',
    dir: 'desc',
  });
  const onSort = (key: SortKey) =>
    setSort((s) =>
      s.key === key
        ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' }
        : { key, dir: key === 'name' ? 'asc' : 'desc' }
    );
  return { sort, onSort };
}

// ---- Actions: download / edit / delete / switch --------------------------

function useDocumentActions(lists: DocumentList[]) {
  const [form, setForm] = useState<{
    key: number;
    doc: Document | null;
  } | null>(null);
  const [deleting, setDeleting] = useState<Document | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [busyIds, setBusyIds] = useState<ReadonlySet<string>>(new Set());

  const setBusy = (id: string, on: boolean) =>
    setBusyIds((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });

  const removeEverywhere = (id: string) => lists.forEach((l) => l.remove(id));

  /** 404: deleted or made Private elsewhere — drop it from the list. */
  const handleGone = (doc: Document, error: unknown) => {
    if (error instanceof ApiError && error.status === 404) {
      removeEverywhere(doc.id);
      toast.error('This document is no longer available', {
        description: `“${doc.name}” was removed from the list.`,
      });
      return true;
    }
    return false;
  };

  /** Downloads the file through the API (with the user's token). */
  async function download(doc: Document) {
    setBusy(doc.id, true);
    try {
      await saveDocument(doc);
    } catch (error) {
      if (!handleGone(doc, error)) {
        toast.error('Couldn’t download the file', {
          description: errorText(error),
        });
      }
    } finally {
      setBusy(doc.id, false);
    }
  }

  async function toggleForMe(list: DocumentList, doc: Document, on: boolean) {
    setBusy(doc.id, true);
    list.upsert({ ...doc, enabled_for_me: on });
    try {
      list.upsert(await documentsApi.setEnabledForMe(doc.id, on));
      toast.success(
        on ? 'Turned on for your chats' : 'Turned off for your chats',
        {
          description: on
            ? `The assistant uses “${doc.name}” in your chats again.`
            : `The assistant no longer uses “${doc.name}” in your chats.`,
        }
      );
    } catch (error) {
      if (!handleGone(doc, error)) {
        list.upsert(doc);
        toast.error('Couldn’t change the setting', {
          description: errorText(error),
        });
      }
    } finally {
      setBusy(doc.id, false);
    }
  }

  async function confirmDelete() {
    if (!deleting) return;
    setDeleteBusy(true);
    try {
      await documentsApi.remove(deleting.id);
      removeEverywhere(deleting.id);
      toast.success('Document deleted', {
        description: `“${deleting.name}” was deleted.`,
      });
      setDeleting(null);
    } catch (error) {
      if (handleGone(deleting, error)) {
        setDeleting(null);
      } else {
        toast.error('Couldn’t delete the document', {
          description: errorText(error),
        });
      }
    } finally {
      setDeleteBusy(false);
    }
  }

  return {
    form,
    openUpload: () => setForm({ key: Date.now(), doc: null }),
    openEdit: (doc: Document) => setForm({ key: Date.now(), doc }),
    closeForm: () => setForm(null),
    deleting,
    setDeleting,
    deleteBusy,
    confirmDelete,
    busyIds,
    download,
    toggleForMe,
  };
}

type Actions = ReturnType<typeof useDocumentActions>;

/**
 * Adds the saved documents to the list and says so with one toast, unless
 * the form already told the user (some files of a batch failed).
 */
function handleSaved(
  list: DocumentList,
  docs: Document[],
  wasEdit: boolean,
  { announce, replacedId }: SavedOptions
) {
  if (replacedId) list.remove(replacedId);
  docs.forEach((d) => list.upsert(d));
  const [doc] = docs;
  if (!doc || !announce) return;
  if (replacedId) {
    toast.success('Document replaced', {
      description: `“${doc.name}” now uses ${doc.file_name}.`,
    });
  } else if (wasEdit) {
    toast.success('Changes saved', {
      description: doc.use_in.includes('smart_columns')
        ? 'Chat uses the changes right away. Smart columns pick them up at their next refresh.'
        : undefined,
    });
  } else if (docs.length === 1) {
    toast.success('Document uploaded', {
      description: `“${doc.name}” was added to the list.`,
    });
  } else {
    toast.success(`${docs.length} documents uploaded`, {
      description: 'They were added to the list.',
    });
  }
}

function DeleteDialog({ actions }: { actions: Actions }) {
  const doc = actions.deleting;
  const everyone =
    doc?.scope === 'organization' || doc?.visibility === 'public';
  return (
    <ConfirmDialog
      open={doc !== null}
      title="Delete document"
      confirmLabel={actions.deleteBusy ? 'Deleting…' : 'Delete'}
      busy={actions.deleteBusy}
      onCancel={() => actions.setDeleting(null)}
      onConfirm={() => void actions.confirmDelete()}
    >
      <p>
        “{doc?.name}” will be deleted{everyone ? ' for everyone' : ''}. Chats
        stop using it right away
        {doc?.use_in.includes('smart_columns')
          ? '; smart columns stop using it after their next refresh'
          : ''}
        . This can’t be undone.
      </p>
    </ConfirmDialog>
  );
}

// ---- Account page → Documents tab ----------------------------------------

type Segment = 'account' | 'organization';

export function AccountDocuments({
  accountId,
  accountName,
}: {
  accountId: string;
  accountName: string;
}) {
  // One list: this account's documents (the user's own + everyone's Public,
  // GET /accounts/{id}/documents) and the documents administrators shared
  // with every account (GET /documents/organization).
  const isAdmin = useIsSchedulingAdmin();
  const loadAccount = useCallback(
    () => documentsApi.listForAccount(accountId),
    [accountId]
  );
  const loadOrganization = useCallback(
    () => documentsApi.listOrganization(),
    []
  );
  const accountList = useDocumentList(loadAccount);
  const orgList = useDocumentList(loadOrganization);
  const list = useCombinedList(accountList, orgList);
  const actions = useDocumentActions([accountList, orgList]);

  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const { sort, onSort } = useSort();

  const rows = useMemo(
    () => (list.docs ? applyFilters(list.docs, filters, sort) : null),
    [list.docs, filters, sort]
  );
  const filtered = JSON.stringify(filters) !== JSON.stringify(NO_FILTERS);

  const context: DocumentFormContext = {
    kind: 'account',
    accountId,
    accountName,
  };

  const uploadButton = <UploadButton onClick={actions.openUpload} />;

  return (
    <div className="space-y-5 rounded-2xl border border-brand-100 bg-brand-50/30 p-4 sm:p-5">
      <section
        aria-labelledby="documents-heading"
        className="rounded-xl border border-gray-200 bg-white"
      >
        <header className="flex flex-wrap items-start justify-between gap-3 border-b border-gray-100 px-5 py-4 sm:flex-nowrap">
          <div>
            <h2
              id="documents-heading"
              className="text-base font-semibold text-gray-900"
            >
              Documents
            </h2>
            <p className="mt-0.5 text-sm text-gray-500">
              Files the AI assistant and your smart columns can use for this
              account, including documents your administrators shared with every
              account.
            </p>
          </div>
          {uploadButton}
        </header>

        <div className="flex flex-wrap items-center gap-3 px-5 pt-4">
          <Toolbar filters={filters} onChange={setFilters} segment="account" />
        </div>

        <div className="p-5 pt-3">
          <ListBody
            list={list}
            rows={rows}
            filtered={filtered}
            onClearFilters={() => setFilters(NO_FILTERS)}
            empty={
              <EmptyState
                title="No documents yet"
                text={`Upload contracts, proposals, account plans or meeting notes for this account. The AI assistant can then answer from them, and your smart columns can use them.`}
                action={uploadButton}
              />
            }
          >
            {(visibleRows) => (
              <DocumentsTable
                rows={visibleRows}
                variant="account"
                isAdmin={isAdmin}
                sort={sort}
                onSort={onSort}
                busyIds={actions.busyIds}
                onDownload={(doc) => void actions.download(doc)}
                onEdit={actions.openEdit}
                onDelete={actions.setDeleting}
              />
            )}
          </ListBody>
        </div>
      </section>

      {actions.form && (
        <DocumentFormSheet
          key={actions.form.key}
          context={context}
          document={actions.form.doc}
          onClose={actions.closeForm}
          onSaved={(docs, options) =>
            handleSaved(list, docs, actions.form?.doc != null, options)
          }
        />
      )}
      <DeleteDialog actions={actions} />
    </div>
  );
}

// ---- Settings → Documents (administrators) -------------------------------

export function OrganizationDocumentsSettings() {
  const loadOrganization = useCallback(
    () => documentsApi.listOrganization(),
    []
  );
  const list = useDocumentList(loadOrganization);
  const actions = useDocumentActions([list]);
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const { sort, onSort } = useSort();
  const rows = useMemo(
    () => (list.docs ? applyFilters(list.docs, filters, sort) : null),
    [list.docs, filters, sort]
  );
  const filtered = JSON.stringify(filters) !== JSON.stringify(NO_FILTERS);
  const uploadButton = <UploadButton onClick={actions.openUpload} />;

  return (
    <section
      aria-labelledby="org-documents-heading"
      className="rounded-xl border border-gray-200 bg-white"
    >
      <header className="flex flex-wrap items-start justify-between gap-3 border-b border-gray-100 px-5 py-4 sm:flex-nowrap">
        <div>
          <h2
            id="org-documents-heading"
            className="text-base font-semibold text-gray-900"
          >
            Organization documents
          </h2>
          <p className="mt-0.5 max-w-2xl text-sm text-gray-500">
            Shared with everyone and used on every account: in chats, and in
            standard smart columns where marked. Custom columns don’t use
            organization documents. “Use in my chats” turns a document off for
            your own chats only.
          </p>
        </div>
        {uploadButton}
      </header>

      <div className="flex flex-wrap items-center gap-3 px-5 pt-4">
        <Toolbar
          filters={filters}
          onChange={setFilters}
          segment="organization"
        />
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
              action={uploadButton}
            />
          }
        >
          {(visibleRows) => (
            <DocumentsTable
              rows={visibleRows}
              variant="organization-admin"
              isAdmin
              sort={sort}
              onSort={onSort}
              busyIds={actions.busyIds}
              onDownload={(doc) => void actions.download(doc)}
              onEdit={actions.openEdit}
              onDelete={actions.setDeleting}
              onToggleForMe={(doc, on) =>
                void actions.toggleForMe(list, doc, on)
              }
            />
          )}
        </ListBody>
      </div>

      {actions.form && (
        <DocumentFormSheet
          key={actions.form.key}
          context={{ kind: 'organization' }}
          document={actions.form.doc}
          onClose={actions.closeForm}
          onSaved={(docs, options) =>
            handleSaved(list, docs, actions.form?.doc != null, options)
          }
        />
      )}
      <DeleteDialog actions={actions} />
    </section>
  );
}

// ---- Small pieces --------------------------------------------------------

function UploadButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex shrink-0 items-center gap-2 rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700"
    >
      <Upload size={16} aria-hidden="true" />
      Upload document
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
      <SearchInput
        label="Search documents"
        value={filters.query}
        onChange={(query) => onChange({ ...filters, query })}
      />
      {segment === 'account' && (
        <FilterSelect
          label="Visibility"
          value={filters.visibility}
          onChange={(v) =>
            onChange({ ...filters, visibility: v as VisibilityFilter })
          }
          options={[
            ['all', 'Any visibility'],
            ['private', 'Private'],
            ['public', 'Public'],
            ['organization', 'Organization'],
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

function ListBody({
  list,
  rows,
  filtered,
  onClearFilters,
  empty,
  children,
}: {
  list: DocumentList;
  rows: Document[] | null;
  filtered: boolean;
  onClearFilters: () => void;
  empty: ReactNode;
  children: (rows: Document[]) => ReactNode;
}) {
  if (list.error) {
    return (
      <div
        role="alert"
        className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
      >
        Couldn’t load documents: {list.error}{' '}
        <button
          type="button"
          onClick={list.reload}
          className="font-medium underline"
        >
          Try again
        </button>
      </div>
    );
  }
  if (!rows) {
    return <CenteredLoading label="Loading documents…" />;
  }
  if (list.docs?.length === 0) return <>{empty}</>;
  if (rows.length === 0) {
    return (
      <div className="flex flex-col items-center gap-2 py-12 text-center text-sm text-gray-500">
        <Info size={18} className="text-gray-400" aria-hidden="true" />
        No documents match {filtered ? 'these filters' : 'your search'}.
        <button
          type="button"
          onClick={onClearFilters}
          className="font-medium text-brand-700 hover:underline"
        >
          Clear filters
        </button>
      </div>
    );
  }
  return <>{children(rows)}</>;
}

function EmptyState({
  title,
  text,
  action,
}: {
  title: string;
  text: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-gray-200 px-6 py-14 text-center">
      <span className="flex h-11 w-11 items-center justify-center rounded-full bg-brand-50 text-brand-600">
        <FolderOpen size={20} aria-hidden="true" />
      </span>
      <h3 className="text-sm font-semibold text-gray-900">{title}</h3>
      <p className="max-w-md text-sm text-gray-500">{text}</p>
      {action}
    </div>
  );
}
