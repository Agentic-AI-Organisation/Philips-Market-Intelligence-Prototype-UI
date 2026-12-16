import { AlertTriangle, Loader2, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useBlocker } from '~/prototype/router';

import {
  NOTE_BODY_MAX,
  NOTE_TITLE_MAX,
  NoteApiError,
  notesApi,
  type Note,
  type NoteUpdate,
} from '~/api/notes';
import { CenteredLoading } from '~/components/CenteredLoading';
import { ConfirmDialog } from '~/components/admin/ConfirmDialog';
import { toast } from '~/components/admin/toast';

import {
  AllNotesButton,
  LoadError,
  NoteGone,
  NotesCard,
  SecondaryButton,
} from './NoteBits';
import { NoteEditor, type NoteEditorHandle } from './NoteEditor';
import type { NotesNav } from './NotesPanel';
import { errorText } from './noteFormat';
import { useDeleteNote } from './useDeleteNote';
import { useAccountNotFoundReporter } from '~/components/account/accountAccess';

/** Title + body as the user last saw them saved (or empty for a new note). */
interface Baseline {
  note: Note | null;
  title: string;
  body: string;
}

const isMac =
  typeof navigator !== 'undefined' &&
  /Mac|iP(hone|ad)/.test(navigator.platform);

/**
 * Create or edit a note. Nothing is kept until Save (or Ctrl+S); leaving with
 * unsaved changes asks "Discard changes?" first, on any in-app navigation,
 * and the browser warns on close/reload. A save refused because the note was
 * saved elsewhere meanwhile (409) offers Load latest / Save mine anyway.
 */
export function NoteEditPage({
  accountId,
  noteId,
  cached,
  nav,
  onSaved,
  onDeleted,
}: {
  accountId: string;
  /** null = a new note. */
  noteId: string | null;
  cached?: Note;
  nav: NotesNav;
  onSaved: (note: Note) => void;
  onDeleted: (id: string) => void;
}) {
  const isNew = noteId === null;
  const [baseline, setBaseline] = useState<Baseline | null>(() =>
    isNew
      ? { note: null, title: '', body: '' }
      : cached
        ? { note: cached, title: cached.title, body: cached.body }
        : null
  );
  const [loadError, setLoadError] = useState<string | null>(null);
  const [gone, setGone] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  const [title, setTitle] = useState(baseline?.title ?? '');
  const [body, setBody] = useState(baseline?.body ?? '');
  /** Bumped to reset the editor's content (Load latest). */
  const [editorKey, setEditorKey] = useState(0);

  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [conflict, setConflict] = useState(false);
  const [loadingLatest, setLoadingLatest] = useState(false);

  const editorRef = useRef<NoteEditorHandle>(null);
  /** Set just before navigating away on purpose (after Save or Delete). */
  const leavingRef = useRef(false);

  const startFrom = useCallback((note: Note) => {
    setBaseline({ note, title: note.title, body: note.body });
    setTitle(note.title);
    setBody(note.body);
    setEditorKey((k) => k + 1);
  }, []);

  // An existing note opened straight on its edit page (no cached copy).
  const reportAccountNotFound = useAccountNotFoundReporter();
  useEffect(() => {
    if (isNew || cached) return;
    let cancelled = false;
    setLoadError(null);
    notesApi
      .get(noteId)
      .then((note) => {
        if (!cancelled) startFrom(note);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (err instanceof NoteApiError && err.isNotFound) {
          onDeleted(noteId);
          setGone(true);
        } else if (!reportAccountNotFound(err)) {
          // (AccountNotFound: the Account page says so instead.)
          setLoadError(errorText(err));
        }
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [noteId, reloadKey]);

  const titleChanged = baseline !== null && title !== baseline.title;
  const bodyChanged = baseline !== null && body !== baseline.body;
  const dirty = titleChanged || bodyChanged;
  const blank = !title.trim() && !body.trim();
  const tooLong = title.length > NOTE_TITLE_MAX || body.length > NOTE_BODY_MAX;
  const canSave = baseline !== null && !saving && !blank && !tooLong;

  // ---- Leaving with unsaved changes --------------------------------------

  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      dirty &&
      !leavingRef.current &&
      (currentLocation.pathname !== nextLocation.pathname ||
        currentLocation.search !== nextLocation.search)
  );

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const leave = (go: () => void) => {
    leavingRef.current = true;
    go();
  };

  // ---- Save --------------------------------------------------------------

  const save = async (force = false) => {
    if (!baseline || !canSave) return;
    // Nothing changed on an existing note: just go back to reading it.
    if (!isNew && !dirty) {
      leave(() => nav.read(noteId, { replace: true }));
      return;
    }
    setSaving(true);
    setSaveError(null);
    try {
      let saved: Note;
      if (isNew) {
        saved = await notesApi.create(accountId, { title, body });
      } else {
        const update: NoteUpdate = {};
        if (titleChanged) update.title = title;
        if (bodyChanged) update.body = body;
        if (!force && baseline.note) {
          update.base_revision = baseline.note.revision;
        }
        saved = await notesApi.update(noteId, update);
      }
      onSaved(saved);
      toast.success(
        isNew ? 'Note created' : 'Note saved',
        isNew ? { tone: 'success' } : undefined
      );
      // Replace the edit page's history entry with the read page.
      leave(() => nav.read(saved.id, { replace: true }));
    } catch (err) {
      if (err instanceof NoteApiError && err.isConflict) {
        setConflict(true);
      } else if (err instanceof NoteApiError && err.isNotFound && !isNew) {
        onDeleted(noteId);
        setSaveError(
          'This note may have been deleted, or you don’t have access to it, so your changes can’t be saved. Copy any text you want to keep.'
        );
      } else {
        setSaveError(errorText(err));
      }
      setSaving(false);
    }
  };
  // The latest save() for the keyboard shortcut.
  const saveRef = useRef(save);
  saveRef.current = save;

  // Ctrl+S / ⌘S anywhere on the page saves instead of saving the web page.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (blocker.state === 'unblocked') {
          void saveRef.current();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [blocker.state]);

  const loadLatest = async () => {
    if (isNew) return;
    setLoadingLatest(true);
    try {
      const latest = await notesApi.get(noteId);
      onSaved(latest);
      startFrom(latest);
      setConflict(false);
      setSaveError(null);
    } catch (err) {
      if (err instanceof NoteApiError && err.isNotFound) {
        onDeleted(noteId);
        setConflict(false);
        setSaveError(
          'This note has been deleted, so your changes can’t be saved. Copy any text you want to keep.'
        );
      } else {
        toast.error('Couldn’t load the latest version', {
          description: errorText(err),
        });
      }
    } finally {
      setLoadingLatest(false);
    }
  };

  const cancel = () => (isNew ? nav.list() : nav.read(noteId));

  const deletion = useDeleteNote((id) => {
    onDeleted(id);
    leave(() => nav.list({ replace: true }));
  });

  // ---- Render ------------------------------------------------------------

  if (gone) return <NoteGone onBack={() => nav.list()} />;

  if (!baseline) {
    return (
      <>
        <AllNotesButton onClick={() => nav.list()} />
        <NotesCard>
          {loadError ? (
            <LoadError
              message={`Couldn’t load this note. ${loadError}`}
              onRetry={() => setReloadKey((k) => k + 1)}
            />
          ) : (
            <CenteredLoading label="Loading note…" />
          )}
        </NotesCard>
      </>
    );
  }

  const placeholderTitle =
    baseline.note && !baseline.note.title
      ? baseline.note.display_title
      : 'Title';

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <AllNotesButton onClick={() => nav.list()} />
        <div className="flex items-center gap-2">
          {!isNew && baseline.note && (
            <SecondaryButton
              icon={Trash2}
              danger
              disabled={saving}
              onClick={() => deletion.ask(baseline.note!)}
            >
              Delete
            </SecondaryButton>
          )}
          <SecondaryButton onClick={cancel} disabled={saving}>
            Cancel
          </SecondaryButton>
          <button
            type="button"
            onClick={() => void save()}
            disabled={!canSave}
            title={
              blank
                ? 'Write a title or some text first'
                : `Save (${isMac ? '⌘S' : 'Ctrl+S'})`
            }
            className="flex items-center gap-2 rounded-lg bg-brand-600 px-4 py-1.5 text-sm font-medium text-white outline-hidden hover:bg-brand-700 focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {saving && (
              <Loader2 size={15} className="animate-spin" aria-hidden="true" />
            )}
            {saving ? 'Saving…' : 'Save'}
          </button>
        </div>
      </div>

      {conflict && (
        <div
          role="alert"
          className="flex flex-col gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 sm:flex-row sm:items-center"
        >
          <AlertTriangle
            size={18}
            aria-hidden="true"
            className="shrink-0 text-amber-600"
          />
          <div className="flex-1 text-sm text-amber-900">
            <p className="font-medium">
              This note was changed somewhere else since you opened it.
            </p>
            <p className="mt-0.5 text-amber-800">
              Load the latest version and lose your changes here, or save yours
              and overwrite the other changes.
            </p>
          </div>
          <div className="flex shrink-0 gap-2">
            <SecondaryButton
              onClick={() => void loadLatest()}
              disabled={loadingLatest || saving}
            >
              {loadingLatest ? 'Loading…' : 'Load latest'}
            </SecondaryButton>
            <button
              type="button"
              onClick={() => void save(true)}
              disabled={saving || loadingLatest || !canSave}
              className="rounded-lg bg-amber-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-amber-700 disabled:opacity-50"
            >
              Save mine anyway
            </button>
          </div>
        </div>
      )}

      {saveError && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          {saveError}
        </div>
      )}

      <NotesCard>
        <div className="flex flex-col px-5 py-5 sm:px-8 sm:py-7">
          <input
            type="text"
            value={title}
            maxLength={NOTE_TITLE_MAX}
            onChange={(e) => setTitle(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                editorRef.current?.focus();
              }
            }}
            placeholder={placeholderTitle}
            aria-label="Title"
            autoFocus={isNew}
            className="w-full border-0 bg-transparent p-0 text-xl font-semibold text-gray-900 outline-hidden placeholder:text-gray-300"
          />
          <p className="mb-4 mt-1 text-xs text-gray-400">
            {isNew ? 'New note' : 'Editing'} · Private to you ·{' '}
            {dirty ? 'Unsaved changes' : 'No changes yet'}
          </p>
          <NoteEditor
            key={editorKey}
            ref={editorRef}
            initialMarkdown={baseline.body}
            onChange={setBody}
            label="Note text"
            placeholder="Start writing…"
            disabled={saving}
          />
          <CharacterCount length={body.length} />
        </div>
      </NotesCard>

      <ConfirmDialog
        open={blocker.state === 'blocked'}
        title="Discard changes?"
        confirmLabel="Discard"
        cancelLabel="Keep editing"
        onCancel={() => blocker.reset?.()}
        onConfirm={() => blocker.proceed?.()}
      >
        <p>
          Your changes haven’t been saved. If you leave now, they’ll be lost.
        </p>
      </ConfirmDialog>
      {deletion.dialog}
    </>
  );
}

/** Shown once the body nears its 20,000-character limit. */
function CharacterCount({ length }: { length: number }) {
  if (length < NOTE_BODY_MAX * 0.9) return null;
  const over = length > NOTE_BODY_MAX;
  return (
    <p
      aria-live="polite"
      className={`mt-3 text-right text-xs ${over ? 'font-medium text-red-600' : 'text-gray-500'}`}
    >
      {length.toLocaleString()} / {NOTE_BODY_MAX.toLocaleString()} characters
      {over && ' — shorten the note to save it'}
    </p>
  );
}
