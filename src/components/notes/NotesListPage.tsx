import {
  Lock,
  Pencil,
  Plus,
  Search,
  StickyNote,
  Trash2,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link } from '~/prototype/router';

import {
  NOTE_SEARCH_MAX,
  NOTES_PAGE_SIZE,
  notesApi,
  notesListQueryKey,
  type NoteSummary,
} from '~/api/notes';
import type { PageRequest } from '~/api/pagination';
import { CenteredLoading } from '~/components/CenteredLoading';
import { useAccountNotFoundReporter } from '~/components/account/accountAccess';
import { Pagination } from '~/components/pagination/Pagination';
import { useServerPagination } from '~/components/pagination/useServerPagination';

import { LoadError, NotesCard } from './NoteBits';
import type { NotesNav } from './NotesPanel';
import { noteDates, snippet } from './noteFormat';
import { useDeleteNote } from './useDeleteNote';

const SEARCH_DELAY_MS = 300;

/**
 * The account's notes, latest edit first, one server page at a time
 * (NOTES_PAGE_SIZE per page); searched on the server.
 */
export function NotesListPage({
  accountId,
  nav,
  onDeleted,
}: {
  accountId: string;
  nav: NotesNav;
  onDeleted: (id: string) => void;
}) {
  const [input, setInput] = useState('');
  const [query, setQuery] = useState('');

  // Search after the user stops typing for a moment.
  useEffect(() => {
    const timer = window.setTimeout(
      () => setQuery(input.trim()),
      SEARCH_DELAY_MS
    );
    return () => window.clearTimeout(timer);
  }, [input]);

  // A new identity (other account or search) sends the list back to page 1.
  // The hook keeps only the latest request, so a slow older page is dropped.
  const reportAccountNotFound = useAccountNotFoundReporter();
  const fetchPage = useCallback(
    (request: PageRequest) =>
      notesApi.list(accountId, { ...request, query }).catch((err: unknown) => {
        // The account itself is gone: the Account page says so instead.
        reportAccountNotFound(err);
        throw err;
      }),
    [accountId, query, reportAccountNotFound]
  );
  const list = useServerPagination(fetchPage, NOTES_PAGE_SIZE, [
    ...notesListQueryKey(accountId),
    query,
  ]);
  const notes = list.items;

  const deletion = useDeleteNote((id) => {
    // Reload the page instead of dropping the row, so `total` and the page
    // stay right. If that empties the last page, the hook steps back a page.
    list.reload();
    onDeleted(id);
  });

  const newButton = (
    <button
      type="button"
      onClick={() => nav.edit('new')}
      className="flex shrink-0 items-center gap-2 rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white outline-hidden hover:bg-brand-700 focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2"
    >
      <Plus size={16} aria-hidden="true" />
      New note
    </button>
  );

  const searching = query !== '';
  // Spinner only when there's nothing to show yet; while another page or
  // search loads, the current rows stay (dimmed).
  const loading = list.loading && notes.length === 0 && !list.error;
  // Nothing to search until the account has notes. Kept while a search is
  // typed or applied, so a search with no matches can still be cleared.
  const showSearch = input !== '' || searching || list.total > 0;

  return (
    <NotesCard labelledBy="notes-heading">
      <header className="flex flex-wrap items-start justify-between gap-3 border-b border-gray-100 px-5 py-4 sm:flex-nowrap">
        <div>
          <h2
            id="notes-heading"
            className="text-base font-semibold text-gray-900"
          >
            Notes
          </h2>
          <p className="mt-0.5 flex flex-wrap items-center gap-1 text-sm text-gray-500">
            <Lock size={13} aria-hidden="true" className="shrink-0" />
            Only you can see your notes. The AI assistant can use them in your
            chats.
          </p>
        </div>
        {newButton}
      </header>

      {showSearch && (
        <div className="px-5 pt-4">
          <div className="relative w-full sm:max-w-sm">
            <Search
              size={16}
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
            />
            <input
              type="search"
              value={input}
              maxLength={NOTE_SEARCH_MAX}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Search notes"
              aria-label="Search notes"
              className="w-full rounded-lg border border-gray-300 py-2 pl-9 pr-9 text-sm outline-hidden focus:border-brand-500 focus:ring-2 focus:ring-brand-100 [&::-webkit-search-cancel-button]:hidden"
            />
            {input && (
              <button
                type="button"
                onClick={() => setInput('')}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-gray-400 hover:text-gray-700"
              >
                <X size={14} aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      )}

      <div className="p-5 pt-3" aria-busy={loading}>
        {list.error ? (
          <LoadError
            message={`Couldn’t load your notes. ${list.error}`}
            onRetry={list.reload}
          />
        ) : loading ? (
          <CenteredLoading label="Loading notes…" />
        ) : notes.length === 0 ? (
          searching ? (
            <div className="flex flex-col items-center gap-3 px-6 py-12 text-center">
              <p className="text-sm text-gray-600">No notes match “{query}”.</p>
              <button
                type="button"
                onClick={() => setInput('')}
                className="text-sm font-medium text-brand-600 hover:underline"
              >
                Clear search
              </button>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-3 px-6 py-14 text-center">
              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-brand-50 text-brand-600">
                <StickyNote size={20} aria-hidden="true" />
              </span>
              <p className="text-sm font-medium text-gray-900">No notes yet</p>
              <p className="max-w-md text-sm text-gray-500">
                Jot down meeting takeaways, pricing sensitivities or next steps
                for this account. The AI assistant can use your notes when you
                ask about it.
              </p>
            </div>
          )
        ) : (
          <>
            {searching && (
              <p className="mb-2 text-xs text-gray-500" aria-live="polite">
                {/* Every match, not just this page. */}
                {list.total} {list.total === 1 ? 'note' : 'notes'} found
              </p>
            )}
            <div className="overflow-hidden rounded-lg border border-gray-200">
              <ul
                aria-busy={list.loading}
                className={`rise-in-stagger divide-y divide-gray-100 transition-opacity ${
                  list.loading ? 'opacity-60' : ''
                }`}
              >
                {notes.map((note) => (
                  <NoteRow
                    key={note.id}
                    note={note}
                    href={nav.readSearch(note.id)}
                    onEdit={() => nav.edit(note.id)}
                    onDelete={() => deletion.ask(note)}
                  />
                ))}
              </ul>
              <Pagination
                page={list.page}
                totalPages={list.totalPages}
                total={list.total}
                rangeStart={list.rangeStart}
                rangeEnd={list.rangeEnd}
                noun="notes"
                busy={list.loading}
                onPageChange={list.setPage}
                showFirstLast
              />
            </div>
          </>
        )}
      </div>
      {deletion.dialog}
    </NotesCard>
  );
}

function NoteRow({
  note,
  href,
  onEdit,
  onDelete,
}: {
  note: NoteSummary;
  href: string;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const text = snippet(note);
  return (
    <li className="group relative flex items-start gap-3 px-4 py-3 transition-colors hover:bg-gray-50">
      <div className="min-w-0 flex-1">
        {/* The title's link covers the whole row (after:inset-0). */}
        <Link
          to={{ search: href }}
          className="block truncate text-sm font-semibold text-gray-900 outline-hidden after:absolute after:inset-0 after:content-[''] focus-visible:after:rounded-xs focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-brand-500"
        >
          {note.display_title}
        </Link>
        {text && (
          <p className="mt-0.5 line-clamp-2 text-sm text-gray-600">{text}</p>
        )}
        <p className="mt-1 text-xs text-gray-400">{noteDates(note)}</p>
      </div>
      <div className="relative z-10 flex shrink-0 items-center gap-1">
        <button
          type="button"
          onClick={onEdit}
          aria-label={`Edit “${note.display_title}”`}
          title="Edit"
          className="rounded-md p-2 text-gray-500 outline-hidden hover:bg-gray-100 hover:text-gray-900 focus-visible:ring-2 focus-visible:ring-brand-500"
        >
          <Pencil size={15} aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={onDelete}
          aria-label={`Delete “${note.display_title}”`}
          title="Delete"
          className="rounded-md p-2 text-gray-500 outline-hidden hover:bg-red-50 hover:text-red-600 focus-visible:ring-2 focus-visible:ring-brand-500"
        >
          <Trash2 size={15} aria-hidden="true" />
        </button>
      </div>
    </li>
  );
}
