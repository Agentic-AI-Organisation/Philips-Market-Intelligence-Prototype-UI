import { FolderOpen, Info, Upload } from 'lucide-react';
import { useCallback, useEffect, useState, type ReactNode } from 'react';

import { ApiError } from '~/api/client';
import {
  DOCUMENTS_PAGE_SIZE,
  documentsApi,
  saveDocument,
  type Document,
  type DocumentListQuery,
  type DocumentListRequest,
  type DocumentsPage,
} from '~/api/documents';
import type { PageRequest } from '~/api/pagination';
import { CenteredLoading } from '~/components/CenteredLoading';
import { useAccountNotFoundReporter } from '~/components/account/accountAccess';
import { ConfirmDialog } from '~/components/admin/ConfirmDialog';
import { toast } from '~/components/admin/toast';
import {
  FilterSelect,
  SearchInput,
} from '~/components/listControls/ListControls';
import { Pagination } from '~/components/pagination/Pagination';
import { useServerPagination } from '~/components/pagination/useServerPagination';
import { useAppQueryClient } from '~/utils/useCachedQuery';

import {
  DocumentFormSheet,
  type DocumentFormContext,
  type SavedOptions,
} from './DocumentFormSheet';
import { DocumentsTable, type SortKey, type SortState } from './DocumentsTable';

const errorText = (error: unknown) =>
  error instanceof Error ? error.message : 'Something went wrong. Try again.';

// ---- Data ----------------------------------------------------------------

/** How often the page is read again while a document on it is processing. */
export const DOCUMENT_STATUS_POLL_MS = 3000;

/** Wait after the last keystroke before searching on the server. */
const SEARCH_DELAY_MS = 300;

/** Not finished yet: "ready" and "failed" are final. */
const isProcessing = (d: Document) =>
  d.status === 'uploaded' || d.status === 'processing';

/**
 * Puts the server's newer copies into the page the user is looking at.
 * Only documents already on the page are updated, and never with an older
 * copy than the one shown (a slow poll mustn't undo an edit saved since).
 * Returns `prev` itself when nothing changed, so nothing re-renders.
 */
function withFreshStatuses(prev: Document[], fresh: Document[]): Document[] {
  const byId = new Map(fresh.map((d) => [d.id, d]));
  let changed = false;
  const next = prev.map((doc) => {
    const latest = byId.get(doc.id);
    if (!latest || latest.updated_at < doc.updated_at) return doc;
    if (
      latest.updated_at === doc.updated_at &&
      latest.status === doc.status &&
      latest.status_detail === doc.status_detail
    ) {
      return doc;
    }
    changed = true;
    return latest;
  });
  return changed ? next : prev;
}

interface PagedDocuments {
  /** This page's rows; null until the first page has arrived. */
  docs: Document[] | null;
  error: string | null;
  /** A new page / search / filter is loading (the old rows stay, dimmed). */
  busy: boolean;
  page: number;
  totalPages: number;
  total: number;
  rangeStart: number;
  rangeEnd: number;
  setPage: (page: number) => void;
  /** Reads the current page again (after an edit or delete). */
  reload: () => void;
  /** Back to page 1 and read it (after an upload: new files are there). */
  reloadFirstPage: () => void;
}

/**
 * One server-paged documents list: search, filters and order go to the
 * server with each page (DOCUMENTS_PAGE_SIZE rows). `load` must be
 * memoized; a new `load` or a different query starts again at page 1.
 *
 * While a document on the page is still uploaded/processing, the page is
 * read again every few seconds, quietly (no spinner; a failed read changes
 * nothing), so statuses turn Ready or Failed without a manual refresh.
 */
function usePagedDocuments(
  load: (request: DocumentListRequest) => Promise<DocumentsPage>,
  query: DocumentListQuery,
  /** Names the list in the cache, e.g. ['documents', 'account', id]. */
  cacheKey: readonly unknown[]
): PagedDocuments {
  const reportAccountNotFound = useAccountNotFoundReporter();
  const queryKey = JSON.stringify(query);
  const fetchPage = useCallback(
    (request: PageRequest) =>
      load({
        ...request,
        ...(JSON.parse(queryKey) as DocumentListQuery),
      }).catch((err: unknown) => {
        // The account itself is gone: the Account page says so instead.
        reportAccountNotFound(err);
        throw err;
      }),
    [load, queryKey, reportAccountNotFound]
  );
  const list = useServerPagination(fetchPage, DOCUMENTS_PAGE_SIZE, [
    ...cacheKey,
    queryKey,
  ]);

  // What's on screen: "page|query" of the rows shown. A request for another
  // page or query dims them; re-reading the same one doesn't.
  const requestKey = `${list.page}|${queryKey}`;
  const [shownKey, setShownKey] = useState<string | null>(null);
  const [everLoaded, setEverLoaded] = useState(false);
  useEffect(() => {
    if (list.loading) return;
    setShownKey(requestKey);
    if (!list.error) setEverLoaded(true);
  }, [list.loading, list.error, requestKey]);

  const rows = list.items;
  const queryClient = useAppQueryClient();

  // Status polls write straight into the cache — into EVERY cached
  // documents list, since the same document can be on several (an account's
  // list, the organization list, other pages/filters). Kept only in this
  // component, a Ready seen here was lost on leaving the tab: coming back
  // showed the cached "Processing" again until the next poll.
  const applyFreshStatuses = useCallback(
    (fresh: Document[]) => {
      queryClient.setQueriesData<DocumentsPage>(
        { queryKey: ['documents'] },
        (prev) => {
          if (!prev || !Array.isArray(prev.items)) return prev;
          const items = withFreshStatuses(prev.items, fresh);
          return items === prev.items ? prev : { ...prev, items };
        }
      );
    },
    [queryClient]
  );

  const shouldPoll = !list.loading && rows.some(isProcessing);
  const { page } = list;
  useEffect(() => {
    if (!shouldPoll) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const schedule = () => {
      if (!stopped) timer = setTimeout(tick, DOCUMENT_STATUS_POLL_MS);
    };
    function tick() {
      // A hidden tab doesn't need fresh statuses; check again later.
      if (document.hidden) {
        schedule();
        return;
      }
      fetchPage({
        limit: DOCUMENTS_PAGE_SIZE,
        offset: (page - 1) * DOCUMENTS_PAGE_SIZE,
      })
        .then((res) => {
          if (!stopped) applyFreshStatuses(res.items);
        })
        // A failed poll changes nothing on screen; the next one retries.
        .catch(() => {})
        .finally(schedule);
    }
    schedule();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [shouldPoll, fetchPage, page, applyFreshStatuses]);

  const { setPage } = list;
  // Any upload, edit or delete re-reads EVERY cached documents list, not
  // just this one: an organization document also shows on every account's
  // list, and other filters/pages of this list may include the change too.
  const reload = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ['documents'] });
  }, [queryClient]);
  const reloadFirstPage = useCallback(() => {
    setPage(1);
    reload();
  }, [setPage, reload]);

  return {
    docs: everLoaded ? rows : null,
    error: list.error,
    busy: list.loading && everLoaded && shownKey !== requestKey,
    page: list.page,
    totalPages: list.totalPages,
    total: list.total,
    rangeStart: list.rangeStart,
    rangeEnd: list.rangeEnd,
    setPage,
    reload,
    reloadFirstPage,
  };
}

// ---- Filtering / sorting -------------------------------------------------

type VisibilityFilter = 'all' | 'private' | 'public' | 'organization';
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

/** The toolbar's choices and the column sort, as a server list query. */
function toListQuery(
  f: Filters,
  search: string,
  sort: SortState
): DocumentListQuery {
  const query: DocumentListQuery = { sort: sort.key, order: sort.dir };
  if (search) query.search = search;
  if (f.visibility !== 'all') query.visibility = f.visibility;
  if (f.feature !== 'all') query.useIn = f.feature;
  if (f.owner !== 'all') query.uploadedBy = f.owner;
  return query;
}

/**
 * Toolbar state, plus the search text once the user stops typing (sent to
 * the server). `filtered` is true while anything narrows the list.
 */
function useFilters() {
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [search, setSearch] = useState('');
  useEffect(() => {
    const timer = window.setTimeout(
      () => setSearch(filters.query.trim()),
      SEARCH_DELAY_MS
    );
    return () => window.clearTimeout(timer);
  }, [filters.query]);
  const clear = () => {
    setFilters(NO_FILTERS);
    setSearch('');
  };
  const filtered = JSON.stringify(filters) !== JSON.stringify(NO_FILTERS);
  return { filters, setFilters, search, clear, filtered };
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

// ---- Actions: download / edit / delete -----------------------------------

function useDocumentActions(list: PagedDocuments) {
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

  /** 404: deleted or made Private elsewhere — read the page again. */
  const handleGone = (doc: Document, error: unknown) => {
    if (error instanceof ApiError && error.status === 404) {
      list.reload();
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

  async function confirmDelete() {
    if (!deleting) return;
    setDeleteBusy(true);
    try {
      await documentsApi.remove(deleting.id);
      // Read the page again, so the total and the page stay right (if that
      // empties the last page, the list steps back a page).
      list.reload();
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
  };
}

type Actions = ReturnType<typeof useDocumentActions>;

/**
 * Reads the list again after a save — page 1 after an upload, where new
 * files are; the current page after an edit — and says so with one toast,
 * unless the form already told the user (some files of a batch failed).
 */
function handleSaved(
  list: PagedDocuments,
  docs: Document[],
  wasEdit: boolean,
  { announce, replacedId }: SavedOptions
) {
  if (docs.length > 0 || replacedId) {
    if (wasEdit) list.reload();
    else list.reloadFirstPage();
  }
  const [doc] = docs;
  if (!doc || !announce) return;
  if (replacedId) {
    toast.success('Document replaced', {
      description: `“${doc.name}” now uses ${doc.file_name}.`,
    });
  } else if (wasEdit) {
    toast.success('Changes saved');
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
        stop using it right away. This can’t be undone.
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
  // One paged list: this account's documents the user may see (their own +
  // everyone's Public) and the documents administrators shared with every
  // account — GET /accounts/{id}/documents returns both.
  const loadPage = useCallback(
    (request: DocumentListRequest) =>
      documentsApi.listForAccount(accountId, request),
    [accountId]
  );
  const { filters, setFilters, search, clear, filtered } = useFilters();
  const { sort, onSort } = useSort();
  const list = usePagedDocuments(loadPage, toListQuery(filters, search, sort), [
    'documents',
    'account',
    accountId,
  ]);
  const actions = useDocumentActions(list);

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
              Files the AI assistant can use for this account, including
              documents your administrators shared with every account.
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
            filtered={filtered}
            onClearFilters={clear}
            empty={
              <EmptyState
                title="No documents yet"
                text="Upload contracts, proposals, account plans or meeting notes for this account. The AI assistant can then answer from them."
              />
            }
          >
            {(visibleRows) => (
              <DocumentsTable
                rows={visibleRows}
                variant="account"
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
  const loadPage = useCallback(
    (request: DocumentListRequest) => documentsApi.listOrganization(request),
    []
  );
  const { filters, setFilters, search, clear, filtered } = useFilters();
  const { sort, onSort } = useSort();
  const list = usePagedDocuments(loadPage, toListQuery(filters, search, sort), [
    'documents',
    'organization',
  ]);
  const actions = useDocumentActions(list);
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
            Shared with everyone and used in chats on every account.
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
          filtered={filtered}
          onClearFilters={clear}
          empty={
            <EmptyState
              title="No organization documents"
              text="Upload product catalogs, playbooks or battlecards that every account team should be able to use."
            />
          }
        >
          {(visibleRows) => (
            <DocumentsTable
              rows={visibleRows}
              variant="organization-admin"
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
  filtered,
  onClearFilters,
  empty,
  children,
}: {
  list: PagedDocuments;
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
  if (!list.docs) {
    return <CenteredLoading label="Loading documents…" />;
  }
  if (list.total === 0 && !list.busy) {
    if (!filtered) return <>{empty}</>;
    return (
      <div className="flex flex-col items-center gap-2 py-12 text-center text-sm text-gray-500">
        <Info size={18} className="text-gray-400" aria-hidden="true" />
        No documents match these filters.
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
  return (
    <div aria-busy={list.busy} className="space-y-3">
      {/* Another page, search or filter is loading: the rows stay, dimmed. */}
      <div
        className={`transition-opacity ${list.busy ? 'pointer-events-none opacity-50' : ''}`}
      >
        {children(list.docs)}
      </div>
      <Pagination
        page={list.page}
        totalPages={list.totalPages}
        total={list.total}
        rangeStart={list.rangeStart}
        rangeEnd={list.rangeEnd}
        noun="documents"
        busy={list.busy}
        onPageChange={list.setPage}
        showFirstLast
      />
    </div>
  );
}

/** Shown when there are no documents; uploading is the header's button. */
function EmptyState({ title, text }: { title: string; text: string }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-gray-200 px-6 py-14 text-center">
      <span className="flex h-11 w-11 items-center justify-center rounded-full bg-brand-50 text-brand-600">
        <FolderOpen size={20} aria-hidden="true" />
      </span>
      <h3 className="text-sm font-semibold text-gray-900">{title}</h3>
      <p className="max-w-md text-sm text-gray-500">{text}</p>
    </div>
  );
}
