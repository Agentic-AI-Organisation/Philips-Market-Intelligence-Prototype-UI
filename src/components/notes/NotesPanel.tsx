import { useCallback, useRef } from 'react';
import { useSearchParams } from '~/prototype/router';

import { notesListQueryKey, type Note } from '~/api/notes';
import { useAppQueryClient } from '~/utils/useCachedQuery';

import { NoteEditPage } from './NoteEditPage';
import { NoteReadPage } from './NoteReadPage';
import { NotesListPage } from './NotesListPage';

export interface NotesNav {
  /** The list. */
  list: (opts?: { replace?: boolean }) => void;
  /** A note's read page. */
  read: (id: string, opts?: { replace?: boolean }) => void;
  /** A note's edit page, or "new". */
  edit: (id: string | 'new', opts?: { replace?: boolean }) => void;
  /** `?…` for a link to a note's read page (keeps the other parameters). */
  readSearch: (id: string) => string;
}

/**
 * Account page → Notes tab. One page at a time, kept in the address:
 *   ?tab=notes                          the list
 *   ?tab=notes&note=<id>                a note's read page
 *   ?tab=notes&note=<id>&mode=edit      editing it (or &note=new)
 * so the browser's Back button, a refresh and links from chat sources all
 * land on the right page.
 */
export function AccountNotes({ accountId }: { accountId: string }) {
  const [params, setParams] = useSearchParams();
  const noteParam = params.get('note');
  const editing = noteParam === 'new' || params.get('mode') === 'edit';

  // Notes already loaded on this tab, so going read → edit → read doesn't
  // flash a loading state. Each page still loads the latest copy.
  const cache = useRef(new Map<string, Note>());

  const searchFor = useCallback(
    (note: string | null, edit: boolean) => {
      const next = new URLSearchParams(params);
      next.set('tab', 'notes');
      if (note) next.set('note', note);
      else next.delete('note');
      if (edit && note !== 'new') next.set('mode', 'edit');
      else next.delete('mode');
      return next;
    },
    [params]
  );

  const nav: NotesNav = {
    list: (opts) => setParams(searchFor(null, false), opts),
    read: (id, opts) => setParams(searchFor(id, false), opts),
    edit: (id, opts) => setParams(searchFor(id, true), opts),
    readSearch: (id) => `?${searchFor(id, false).toString()}`,
  };

  const remember = (note: Note) => cache.current.set(note.id, note);
  // The notes list is cached: a save or delete re-reads it (every page and
  // search), so going back to the list shows the change.
  const client = useAppQueryClient();
  const refreshList = () =>
    void client.invalidateQueries({ queryKey: notesListQueryKey(accountId) });
  const saved = (note: Note) => {
    remember(note);
    refreshList();
  };
  const forget = (id: string) => {
    cache.current.delete(id);
    refreshList();
  };

  let page;
  if (!noteParam) {
    page = <NotesListPage accountId={accountId} nav={nav} onDeleted={forget} />;
  } else if (editing) {
    const id = noteParam === 'new' ? null : noteParam;
    page = (
      <NoteEditPage
        key={noteParam}
        accountId={accountId}
        noteId={id}
        cached={id ? cache.current.get(id) : undefined}
        nav={nav}
        onSaved={saved}
        onDeleted={forget}
      />
    );
  } else {
    page = (
      <NoteReadPage
        key={noteParam}
        noteId={noteParam}
        cached={cache.current.get(noteParam)}
        nav={nav}
        onLoaded={remember}
        onDeleted={forget}
      />
    );
  }

  return (
    <div className="space-y-5 rounded-2xl border border-brand-100 bg-brand-50/30 p-4 sm:p-5">
      {page}
    </div>
  );
}
