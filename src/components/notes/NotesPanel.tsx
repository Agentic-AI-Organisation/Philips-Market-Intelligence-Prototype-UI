import { ArrowLeft, Check, Loader2, Lock, Pencil, Plus, Search, StickyNote, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import {
  NOTE_BODY_MAX,
  displayTitle,
  notesApi,
  plainText,
  type AccountNote,
  type NoteInput,
} from '~/api/notes';
import { ConfirmDialog } from '~/components/admin/ConfirmDialog';
import { toast } from '~/components/admin/toast';
import { useSearchParams } from '~/prototype/router';

import { NOTE_PROSE, NoteEditor } from './NoteEditor';
import { markdownToHtml } from './noteMarkdown';

/** `?note=new` opens an empty note in edit mode. */
const NEW = 'new';

type View = 'list' | 'read' | 'edit';

interface Current {
  /** Which edit session this is; a new draft gets a fresh key. */
  key: string;
  /** Saved note being edited; null for a new note not saved yet. */
  id: string | null;
  /** The text when editing started, to tell whether anything changed. */
  original: NoteInput;
  draft: NoteInput;
}

function errorMessage(error: unknown): string {
  const detail = (error as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail;
  if (typeof detail === 'string') return detail;
  if (Array.isArray(detail) && typeof detail[0]?.msg === 'string') return detail[0].msg;
  return error instanceof Error ? error.message : 'Something went wrong. Try again.';
}

function edited(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const minutes = Math.floor(diff / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  if (hours < 48) return 'yesterday';
  return day(iso);
}

function day(iso: string): string {
  const date = new Date(iso);
  const sameYear = date.getFullYear() === new Date().getFullYear();
  return date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: sameYear ? undefined : 'numeric' });
}

/** Preview text under the title; skips the first line when it is the title. */
function snippet(note: Pick<AccountNote, 'title' | 'body'>): string {
  let text = plainText(note.body);
  if (!note.title.trim()) text = text.split('\n').slice(1).join('\n');
  text = text.replace(/\s+/g, ' ').trim();
  return text.length > 220 ? `${text.slice(0, 217).trimEnd()}…` : text;
}

const isDirty = (c: Current | null) =>
  !!c && (c.draft.title !== c.original.title || c.draft.body !== c.original.body);

/**
 * Account page → Notes tab. The signed-in user's own notes for this account.
 * One page at a time, full width:
 * - list (`?tab=notes`): every note, with Edit and Delete on each row;
 * - read (`&note=<id>`): the note as a page;
 * - edit (`&note=<id>&mode=edit`, or `&note=new`): changes are kept only when
 *   the user presses Save (no autosave in the first release). Leaving with
 *   unsaved changes asks first.
 * Notes are private and the assistant uses them in the user's chats about
 * this account when they're relevant.
 */
export function AccountNotes({ accountId, accountName }: { accountId: string; accountName: string }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const noteParam = searchParams.get('note');
  const view: View = !noteParam
    ? 'list'
    : noteParam === NEW || searchParams.get('mode') === 'edit'
      ? 'edit'
      : 'read';

  const [notes, setNotes] = useState<AccountNote[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [current, setCurrent] = useState<Current | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; title: string } | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  /** Where to go once the user agrees to drop unsaved changes. */
  const [pendingLeave, setPendingLeave] = useState<(() => void) | null>(null);

  const currentRef = useRef<Current | null>(null);
  const dirty = isDirty(current);

  const go = useCallback(
    (note: string | null, mode?: 'edit', replace = false) => {
      const params: Record<string, string> = { tab: 'notes' };
      if (note) params.note = note;
      if (mode) params.mode = mode;
      setSearchParams(params, { replace });
    },
    [setSearchParams]
  );

  // The browser's own warning when the page is closed or reloaded mid-edit.
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  // ---- edit sessions ------------------------------------------------------

  const setDraftState = (next: Current | null) => {
    currentRef.current = next;
    setCurrent(next);
  };

  const startEdit = useCallback((note: AccountNote | null) => {
    const text = note ? { title: note.title, body: note.body } : { title: '', body: '' };
    setDraftState({ key: note ? note.id : `new-${Date.now()}`, id: note?.id ?? null, original: text, draft: text });
    setSaveError(null);
  }, []);

  // Follow the address: start or end an edit session as the view changes.
  useEffect(() => {
    if (view !== 'edit') {
      if (currentRef.current) setDraftState(null);
      return;
    }
    if (!notes) return;
    const cur = currentRef.current;
    if (noteParam === NEW) {
      // Just saved: the draft stays until the address moves on to the note.
      if (!cur) startEdit(null);
      return;
    }
    if (cur && cur.id === noteParam) return;
    const note = notes.find((n) => n.id === noteParam);
    if (note) startEdit(note);
    else setDraftState(null);
  }, [view, noteParam, notes, startEdit]);

  useEffect(() => {
    let cancelled = false;
    notesApi
      .list(accountId)
      .then((list) => !cancelled && setNotes(list))
      .catch((error) => !cancelled && setLoadError(errorMessage(error)));
    return () => {
      cancelled = true;
    };
  }, [accountId]);

  function changeDraft(part: Partial<NoteInput>) {
    const cur = currentRef.current;
    if (!cur) return;
    setDraftState({ ...cur, draft: { ...cur.draft, ...part } });
    if (saveError) setSaveError(null);
  }

  /** Runs `action` now, or after the user agrees to drop unsaved changes. */
  function leaveEdit(action: () => void) {
    if (isDirty(currentRef.current)) setPendingLeave(() => action);
    else action();
  }

  async function save() {
    const cur = currentRef.current;
    if (!cur || saving) return;
    const { draft } = cur;
    if (!draft.title.trim() && !draft.body.trim()) {
      setSaveError('Add a title or some text before saving.');
      return;
    }
    if (draft.body.length > NOTE_BODY_MAX) {
      setSaveError(`Notes can be up to ${NOTE_BODY_MAX.toLocaleString()} characters. Shorten this one or split it into two.`);
      return;
    }
    setSaving(true);
    setSaveError(null);
    try {
      const saved = cur.id ? await notesApi.update(cur.id, draft) : await notesApi.create(accountId, draft);
      setNotes((prev) =>
        cur.id ? (prev?.map((n) => (n.id === saved.id ? saved : n)) ?? prev) : [saved, ...(prev ?? [])]
      );
      // Saved text becomes the baseline (nothing unsaved) until the read page opens.
      setDraftState({ ...cur, id: saved.id, original: cur.draft });
      toast.success(cur.id ? 'Note saved' : 'Note created');
      go(saved.id, undefined, true);
    } catch (error) {
      setSaveError(errorMessage(error));
    } finally {
      setSaving(false);
    }
  }

  // ---- delete -------------------------------------------------------------

  async function deleteNote() {
    if (!deleteTarget) return;
    setDeleteBusy(true);
    try {
      await notesApi.remove(deleteTarget.id);
      if (currentRef.current?.id === deleteTarget.id) setDraftState(null);
      setNotes((prev) => prev?.filter((n) => n.id !== deleteTarget.id) ?? prev);
      toast.success('Note deleted', { description: `“${deleteTarget.title}” was deleted.` });
      setDeleteTarget(null);
      if (view !== 'list') go(null, undefined, true);
    } catch (error) {
      toast.error("Couldn't delete the note", { description: errorMessage(error) });
    } finally {
      setDeleteBusy(false);
    }
  }

  // ---- views ----------------------------------------------------------------

  const rows = useMemo(() => {
    if (!notes) return null;
    const q = search.trim().toLowerCase();
    const filtered = q
      ? notes.filter((n) => `${n.title}\n${plainText(n.body)}`.toLowerCase().includes(q))
      : [...notes];
    return filtered.sort((a, b) => (a.updated_at < b.updated_at ? 1 : -1));
  }, [notes, search]);

  const shownNote = noteParam && noteParam !== NEW ? notes?.find((n) => n.id === noteParam) : undefined;

  let content: React.ReactNode;
  if (loadError) {
    content = (
      <p className="m-5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
        Couldn't load your notes: {loadError}
      </p>
    );
  } else if (!notes || !rows) {
    content = (
      <p className="flex items-center gap-2 px-5 py-10 text-sm text-gray-500">
        <Loader2 size={16} className="animate-spin" />
        Loading notes…
      </p>
    );
  } else if (view === 'list') {
    content = (
      <NotesList
        accountName={accountName}
        total={notes.length}
        rows={rows}
        search={search}
        onSearch={setSearch}
        onNew={() => go(NEW)}
        onOpen={(id) => go(id)}
        onEdit={(id) => go(id, 'edit')}
        onDelete={(n) => setDeleteTarget({ id: n.id, title: displayTitle(n) })}
      />
    );
  } else if (view === 'edit' && current) {
    const isNew = !current.id;
    const empty = !current.draft.title.trim() && !current.draft.body.trim();
    content = (
      <div
        onKeyDown={(e) => {
          if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
            e.preventDefault();
            if (dirty && !empty) void save();
          }
        }}
      >
        <NotePage
          onBack={() => leaveEdit(() => go(null))}
          actions={
            <>
              {saveError ? (
                <span className="max-w-xs truncate text-xs text-red-600" title={saveError}>
                  {saveError}
                </span>
              ) : (
                dirty && <span className="text-xs text-amber-700">Unsaved changes</span>
              )}
              {!isNew && (
                <button
                  type="button"
                  onClick={() => setDeleteTarget({ id: current.id!, title: displayTitle(current.original) })}
                  className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm font-medium text-gray-500 hover:bg-red-50 hover:text-red-700"
                >
                  <Trash2 size={15} />
                  Delete
                </button>
              )}
              <button
                type="button"
                onClick={() => leaveEdit(() => go(isNew ? null : current.id))}
                className="rounded-lg border border-gray-200 bg-white px-3.5 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void save()}
                disabled={!dirty || empty || saving}
                title="Save (Ctrl+S)"
                className="flex items-center gap-1.5 rounded-lg bg-brand-600 px-3.5 py-1.5 text-sm font-medium text-white hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {saving ? <Loader2 size={15} className="animate-spin" /> : <Check size={15} />}
                Save
              </button>
            </>
          }
        >
          <NoteEditor
            noteKey={current.key}
            title={current.draft.title}
            body={current.draft.body}
            defaultTitle={
              current.draft.body.trim() ? displayTitle({ title: '', body: current.draft.body }) : 'Untitled note'
            }
            autoFocus={isNew}
            onTitleChange={(title) => changeDraft({ title })}
            onBodyChange={(body) => changeDraft({ body })}
          />
        </NotePage>
      </div>
    );
  } else if (shownNote) {
    content = (
      <NotePage
        onBack={() => go(null)}
        actions={
          <>
            <button
              type="button"
              onClick={() => setDeleteTarget({ id: shownNote.id, title: displayTitle(shownNote) })}
              className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm font-medium text-gray-500 hover:bg-red-50 hover:text-red-700"
            >
              <Trash2 size={15} />
              Delete
            </button>
            <button
              type="button"
              onClick={() => go(shownNote.id, 'edit')}
              className="flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3.5 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-50"
            >
              <Pencil size={14} />
              Edit
            </button>
          </>
        }
      >
        <ReadNote note={shownNote} onEdit={() => go(shownNote.id, 'edit')} />
      </NotePage>
    );
  } else {
    content = (
      <NotePage onBack={() => go(null)}>
        <div className="flex flex-col items-center gap-2 py-16 text-center text-sm text-gray-500">
          <StickyNote size={22} className="text-gray-300" />
          This note was deleted, or it isn't one of yours.
        </div>
      </NotePage>
    );
  }

  return (
    <div className="rounded-2xl border border-brand-100 bg-brand-50/30 p-4 sm:p-5">
      <section className="rounded-xl border border-gray-200 bg-white">{content}</section>

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Delete note"
        confirmLabel="Delete"
        busy={deleteBusy}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void deleteNote()}
      >
        <p>“{deleteTarget?.title}” will be deleted. The assistant stops using it right away.</p>
      </ConfirmDialog>

      <ConfirmDialog
        open={pendingLeave !== null}
        title="Discard changes?"
        confirmLabel="Discard"
        cancelLabel="Keep editing"
        onCancel={() => setPendingLeave(null)}
        onConfirm={() => {
          const action = pendingLeave;
          setPendingLeave(null);
          setDraftState(null);
          action?.();
        }}
      >
        <p>Your changes to this note haven't been saved.</p>
      </ConfirmDialog>
    </div>
  );
}

// ---------------------------------------------------------------------------
// List
// ---------------------------------------------------------------------------

function NotesList({
  accountName,
  total,
  rows,
  search,
  onSearch,
  onNew,
  onOpen,
  onEdit,
  onDelete,
}: {
  accountName: string;
  total: number;
  rows: AccountNote[];
  search: string;
  onSearch: (value: string) => void;
  onNew: () => void;
  onOpen: (id: string) => void;
  onEdit: (id: string) => void;
  onDelete: (note: AccountNote) => void;
}) {
  return (
    <>
      <header className="flex flex-wrap items-start justify-between gap-3 border-b border-gray-100 px-5 py-4 sm:flex-nowrap">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-base font-semibold text-gray-900">Notes</h2>
            <OnlyYou />
          </div>
          <p className="mt-0.5 text-sm text-gray-500">
            Your own notes for {accountName}. The AI assistant uses them in your chats about this
            account when they're relevant.
          </p>
        </div>
        <button
          type="button"
          onClick={onNew}
          className="flex shrink-0 items-center gap-2 rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700"
        >
          <Plus size={16} />
          New note
        </button>
      </header>

      {total === 0 ? (
        <div className="flex flex-col items-center gap-3 px-6 py-16 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-amber-50 text-amber-600 ring-1 ring-amber-100">
            <StickyNote size={22} />
          </span>
          <div>
            <p className="text-sm font-medium text-gray-900">No notes for {accountName} yet</p>
            <p className="mx-auto mt-1 max-w-md text-sm text-gray-500">
              Write down what you learn about this account: meeting outcomes, contacts, pricing
              details. Ask the assistant about them in your chats.
            </p>
          </div>
          <button
            type="button"
            onClick={onNew}
            className="flex items-center gap-2 rounded-lg border border-gray-200 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
          >
            <Plus size={16} />
            Write your first note
          </button>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3 px-5 pt-4">
            <label className="flex w-full items-center gap-2 rounded-lg border border-gray-200 px-3 py-2 focus-within:border-brand-500 focus-within:ring-2 focus-within:ring-brand-500/15 sm:max-w-sm">
              <Search size={15} className="text-gray-400" />
              <input
                value={search}
                onChange={(e) => onSearch(e.target.value)}
                placeholder="Search notes"
                aria-label="Search notes"
                className="w-full border-0 bg-transparent p-0 text-sm text-gray-900 placeholder:text-gray-400 focus:outline-hidden"
              />
            </label>
            <p className="text-xs text-gray-500">
              {search.trim() ? `${rows.length} of ${total}` : total} {total === 1 ? 'note' : 'notes'} · latest edit first
            </p>
          </div>
          <ul className="divide-y divide-gray-100 px-2 py-2 sm:px-3">
            {rows.map((n) => {
              const text = snippet(n);
              const title = displayTitle(n);
              return (
                <li key={n.id} className="group flex items-start gap-2 rounded-lg hover:bg-gray-50">
                  <button
                    type="button"
                    onClick={() => onOpen(n.id)}
                    className="flex min-w-0 flex-1 items-start gap-3 px-3 py-3.5 text-left"
                  >
                    <StickyNote size={18} className="mt-0.5 shrink-0 text-amber-500" />
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium text-gray-900">{title}</span>
                      {text && (
                        <span className="mt-0.5 line-clamp-2 block text-sm leading-relaxed text-gray-500">{text}</span>
                      )}
                      <span className="mt-1 block text-xs text-gray-400">
                        Edited {edited(n.updated_at)} · Created {day(n.created_at)}
                      </span>
                    </span>
                  </button>
                  <div className="flex shrink-0 items-center gap-0.5 py-3 pr-2">
                    <IconButton label={`Edit “${title}”`} onClick={() => onEdit(n.id)}>
                      <Pencil size={15} />
                    </IconButton>
                    <IconButton label={`Delete “${title}”`} danger onClick={() => onDelete(n)}>
                      <Trash2 size={15} />
                    </IconButton>
                  </div>
                </li>
              );
            })}
            {rows.length === 0 && (
              <li className="px-3 py-8 text-center text-sm text-gray-500">No notes match “{search}”.</li>
            )}
          </ul>
        </>
      )}
    </>
  );
}

function IconButton({
  label,
  danger,
  onClick,
  children,
}: {
  label: string;
  danger?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      onClick={onClick}
      className={`flex h-8 w-8 items-center justify-center rounded-md text-gray-400 hover:bg-white hover:shadow-xs ${
        danger ? 'hover:text-red-600' : 'hover:text-gray-800'
      }`}
    >
      {children}
    </button>
  );
}

// ---------------------------------------------------------------------------
// Note page (read and edit)
// ---------------------------------------------------------------------------

function NotePage({
  onBack,
  actions,
  children,
}: {
  onBack: () => void;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 px-4 py-2.5 sm:px-5">
        <button
          type="button"
          onClick={onBack}
          className="flex items-center gap-1.5 rounded-lg px-1.5 py-1 text-sm font-medium text-brand-700 hover:bg-brand-50"
        >
          <ArrowLeft size={16} />
          All notes
        </button>
        {actions && <div className="flex flex-wrap items-center justify-end gap-2">{actions}</div>}
      </div>
      <div className="mx-auto flex min-h-[520px] w-full max-w-4xl flex-col px-5 py-6 sm:px-10 sm:py-8">{children}</div>
    </>
  );
}

function ReadNote({ note, onEdit }: { note: AccountNote; onEdit: () => void }) {
  const html = useMemo(() => markdownToHtml(note.body), [note.body]);
  return (
    <article>
      <OnlyYou />
      <h1 className="mt-3 text-2xl font-bold leading-tight text-gray-900 sm:text-3xl">{displayTitle(note)}</h1>
      <p className="mt-2 text-xs text-gray-500">
        Created {day(note.created_at)} · Edited {edited(note.updated_at)}
      </p>
      <hr className="my-5 border-gray-100" />
      {note.body.trim() ? (
        <div
          className={`${NOTE_PROSE} text-[15px]`}
          // markdownToHtml escapes all text and only lets http(s)/mailto links through.
          dangerouslySetInnerHTML={{ __html: html }}
        />
      ) : (
        <button type="button" onClick={onEdit} className="text-sm text-gray-400 hover:text-gray-600">
          This note has no text yet. Click Edit to add some.
        </button>
      )}
    </article>
  );
}

function OnlyYou() {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-gray-100 px-2 py-0.5 text-[11px] font-medium text-gray-600">
      <Lock size={11} />
      Only you
    </span>
  );
}
