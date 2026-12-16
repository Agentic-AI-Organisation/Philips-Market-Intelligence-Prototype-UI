import { Lock, Pencil, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';

import { NoteApiError, notesApi, type Note } from '~/api/notes';
import { CenteredLoading } from '~/components/CenteredLoading';

import {
  AllNotesButton,
  LoadError,
  NoteGone,
  NotesCard,
  SecondaryButton,
} from './NoteBits';
import { NOTE_BODY_CLASS } from './NoteEditor';
import type { NotesNav } from './NotesPanel';
import { errorText, noteDates } from './noteFormat';
import { markdownToHtml } from './noteMarkdown';
import { useDeleteNote } from './useDeleteNote';
import { useAccountNotFoundReporter } from '~/components/account/accountAccess';

/** One note shown as a page, with Edit and Delete. */
export function NoteReadPage({
  noteId,
  cached,
  nav,
  onLoaded,
  onDeleted,
}: {
  noteId: string;
  cached?: Note;
  nav: NotesNav;
  onLoaded: (note: Note) => void;
  onDeleted: (id: string) => void;
}) {
  const [note, setNote] = useState<Note | null>(cached ?? null);
  const [gone, setGone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  // Always load the latest copy; a cached one shows meanwhile.
  const reportAccountNotFound = useAccountNotFoundReporter();
  useEffect(() => {
    let cancelled = false;
    setError(null);
    notesApi
      .get(noteId)
      .then((latest) => {
        if (cancelled) return;
        setNote(latest);
        onLoaded(latest);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (err instanceof NoteApiError && err.isNotFound) {
          onDeleted(noteId);
          setGone(true);
        } else if (!reportAccountNotFound(err)) {
          // (AccountNotFound: the Account page says so instead.)
          setError(errorText(err));
        }
      });
    return () => {
      cancelled = true;
    };
    // onLoaded/onDeleted only update the parent's cache.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [noteId, reloadKey]);

  const deletion = useDeleteNote((id) => {
    onDeleted(id);
    nav.list({ replace: true });
  });

  const html = useMemo(() => (note ? markdownToHtml(note.body) : ''), [note]);

  if (gone) return <NoteGone onBack={() => nav.list()} />;

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <AllNotesButton onClick={() => nav.list()} />
        {note && (
          <div className="flex items-center gap-2">
            <SecondaryButton icon={Pencil} onClick={() => nav.edit(note.id)}>
              Edit
            </SecondaryButton>
            <SecondaryButton
              icon={Trash2}
              danger
              onClick={() => deletion.ask(note)}
            >
              Delete
            </SecondaryButton>
          </div>
        )}
      </div>

      <NotesCard labelledBy="note-title">
        {note ? (
          <article className="px-5 py-5 sm:px-8 sm:py-7">
            <h2
              id="note-title"
              className="break-words text-xl font-semibold text-gray-900"
            >
              {note.display_title}
            </h2>
            <p className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-gray-500">
              <Lock size={12} aria-hidden="true" />
              Private · {noteDates(note)}
            </p>
            <div className="mt-5 border-t border-gray-100 pt-5">
              {note.body.trim() ? (
                <div
                  className={NOTE_BODY_CLASS}
                  // markdownToHtml escapes all text and keeps only http(s)
                  // and mailto links, so this is safe to render.
                  dangerouslySetInnerHTML={{ __html: html }}
                />
              ) : (
                <p className="text-sm italic text-gray-400">
                  This note has no text yet.
                </p>
              )}
            </div>
          </article>
        ) : error ? (
          <LoadError
            message={`Couldn’t load this note. ${error}`}
            onRetry={() => setReloadKey((k) => k + 1)}
          />
        ) : (
          <CenteredLoading label="Loading note…" />
        )}
      </NotesCard>
      {deletion.dialog}
    </>
  );
}
