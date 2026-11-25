import { Pencil, Plus, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';

import { ApiError } from '~/api/client';
import { promptsApi, type SavedPrompt } from '~/api/prompts';
import { ConfirmDialog } from '~/components/admin/ConfirmDialog';
import { Sheet } from '~/components/admin/Sheet';
import { isAccessDenied } from '~/utils/adminRole';

interface SavedLibraryTabProps {
  search: string;
  onUse: (text: string) => void;
}

const SAVED_PROMPT_CAP = 15;
const RENDER_CAP = 15;

/** The user's own collection, persisted server-side. Full CRUD. */
export function SavedLibraryTab({ search, onUse }: SavedLibraryTabProps) {
  const [prompts, setPrompts] = useState<SavedPrompt[] | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<SavedPrompt | null>(null);
  const [deleting, setDeleting] = useState<SavedPrompt | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    promptsApi
      .listSavedPrompts()
      .then((list) => {
        if (cancelled) return;
        setPrompts(list);
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(
          isAccessDenied(err)
            ? 'Saved prompts need you to be signed in with access. Ask your administrator.'
            : err instanceof Error
              ? err.message
              : 'Failed to load saved prompts'
        );
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return prompts ?? [];
    return (prompts ?? []).filter((p) =>
      [p.name, p.prompt_text].some((t) => t.toLowerCase().includes(q))
    );
  }, [prompts, search]);
  const rendered = useMemo(() => filtered.slice(0, RENDER_CAP), [filtered]);

  async function refreshList() {
    try {
      setPrompts(await promptsApi.listSavedPrompts());
    } catch {
      // The list error state covers failures on the next mount.
    }
  }

  async function confirmDelete() {
    if (!deleting) return;
    setDeleting(null);
    try {
      await promptsApi.deleteSavedPrompt(deleting.id);
    } catch (err) {
      if (!(err instanceof ApiError && err.status === 404)) {
        setError(err instanceof Error ? err.message : 'Could not delete.');
        return;
      }
      // 404 (missing or someone else's) converges on the refresh below.
    }
    await refreshList();
  }

  if (loading && !prompts) {
    return (
      <div className="flex flex-col gap-3">
        {Array.from({ length: 3 }).map((_, i) => (
          <div
            key={i}
            className="rounded-xl border border-gray-200 bg-white p-4"
          >
            <div className="h-4 w-48 animate-pulse rounded bg-gray-100" />
            <div className="mt-2 h-4 w-full animate-pulse rounded bg-gray-100" />
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3 pb-5">
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs text-gray-500">
          {(prompts?.length ?? 0) > 0 && (
            <span
              className={
                (prompts?.length ?? 0) >= SAVED_PROMPT_CAP
                  ? 'inline-flex items-center rounded-full bg-amber-50 px-2 py-0.5 font-medium text-amber-700 ring-1 ring-inset ring-amber-600/20'
                  : 'font-medium text-gray-700'
              }
            >
              {prompts?.length ?? 0} / {SAVED_PROMPT_CAP} saved
            </span>
          )}
        </p>
        <button
          type="button"
          onClick={() => {
            setEditing(null);
            setFormOpen(true);
          }}
          disabled={(prompts?.length ?? 0) >= SAVED_PROMPT_CAP}
          title={
            (prompts?.length ?? 0) >= SAVED_PROMPT_CAP
              ? 'Limit reached — delete one first'
              : undefined
          }
          className="flex shrink-0 items-center gap-1.5 rounded-lg bg-brand-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-50"
        >
          <Plus size={14} aria-hidden="true" />
          Create prompt
        </button>
      </div>
      {(prompts?.length ?? 0) >= SAVED_PROMPT_CAP && (
        <p className="text-xs text-gray-500">
          Limit reached — delete one before adding another.
        </p>
      )}
      {error && (
        <p
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700"
        >
          {error}
        </p>
      )}

      {filtered.length === 0 && !error ? (
        <p className="py-6 text-center text-sm text-gray-500">
          {search
            ? 'No saved prompts match your search.'
            : 'No saved prompts yet.'}
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {rendered.map((row) => (
            <li
              key={row.id}
              className="rounded-xl border border-gray-200 bg-white p-4 transition-colors hover:border-brand-300 hover:bg-brand-50/50 hover:shadow-xs"
            >
              <div
                role="button"
                tabIndex={0}
                aria-label={`Load prompt ${row.name} into chat`}
                title="Click to load into chat"
                onClick={(e) => {
                  if ((e.target as HTMLElement).closest('button')) return;
                  onUse(row.prompt_text);
                }}
                onKeyDown={(e) => {
                  if (
                    (e.target as HTMLElement).closest('button') ||
                    (e.key !== 'Enter' && e.key !== ' ')
                  ) {
                    return;
                  }
                  e.preventDefault();
                  onUse(row.prompt_text);
                }}
                className="cursor-pointer rounded-lg outline-hidden focus-visible:ring-2 focus-visible:ring-brand-500"
              >
                <div className="flex items-center justify-between gap-3">
                  <p className="min-w-0 flex-1 truncate text-sm font-medium text-gray-900">
                    {row.name}
                  </p>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setEditing(row);
                        setFormOpen(true);
                      }}
                      aria-label={`Edit ${row.name}`}
                      className="rounded-lg p-1.5 text-gray-500 hover:bg-gray-100 hover:text-gray-700"
                    >
                      <Pencil size={16} />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleting(row)}
                      aria-label={`Delete ${row.name}`}
                      className="rounded-lg p-1.5 text-gray-500 hover:bg-red-50 hover:text-red-700"
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                </div>
                <p className="mt-1 line-clamp-3 text-xs leading-snug text-gray-600">
                  {row.prompt_text}
                </p>
              </div>
            </li>
          ))}
        </ul>
      )}
      {filtered.length > RENDER_CAP && (
        <p className="text-center text-xs text-gray-400">
          Showing first {RENDER_CAP} of {filtered.length.toLocaleString()} —
          refine search
        </p>
      )}

      <SavedPromptFormSheet
        open={formOpen}
        onClose={() => setFormOpen(false)}
        editing={editing}
        onSaved={() => void refreshList()}
      />

      <ConfirmDialog
        open={deleting !== null}
        title={`Delete “${deleting?.name ?? ''}”?`}
        confirmLabel="Delete prompt"
        onCancel={() => setDeleting(null)}
        onConfirm={() => void confirmDelete()}
      >
        <p>This removes the prompt outright, there&apos;s no undo.</p>
      </ConfirmDialog>
    </div>
  );
}

function SavedPromptFormSheet({
  open,
  onClose,
  editing,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  editing: SavedPrompt | null;
  onSaved: () => void;
}) {
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={editing ? 'Edit saved prompt' : 'Create prompt'}
    >
      {open && (
        <SavedPromptForm
          key={editing?.id ?? 'new'}
          editing={editing}
          onCancel={onClose}
          onSaved={() => {
            onSaved();
            onClose();
          }}
        />
      )}
    </Sheet>
  );
}

function SavedPromptForm({
  editing,
  onCancel,
  onSaved,
}: {
  editing: SavedPrompt | null;
  onCancel: () => void;
  onSaved: () => void;
}) {
  const isEdit = editing !== null;
  const [name, setName] = useState(editing?.name ?? '');
  const [promptText, setPromptText] = useState(editing?.prompt_text ?? '');
  const [showErrors, setShowErrors] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setShowErrors(true);
    if (!name.trim() || !promptText.trim()) return;
    setSubmitting(true);
    setServerError(null);
    try {
      if (editing) {
        const payload: { name?: string; prompt_text?: string } = {};
        if (name.trim() !== editing.name) payload.name = name.trim();
        if (promptText.trim() !== editing.prompt_text)
          payload.prompt_text = promptText.trim();
        if (Object.keys(payload).length > 0) {
          await promptsApi.updateSavedPrompt(editing.id, payload);
        }
      } else {
        await promptsApi.createSavedPrompt({
          name: name.trim(),
          prompt_text: promptText.trim(),
        });
      }
      onSaved();
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        onSaved();
      } else if (err instanceof ApiError && err.status === 409) {
        const isGeneric = !err.message || err.message.includes('status code 409');
        setServerError(
          isGeneric
            ? `Saved prompt limit reached (${SAVED_PROMPT_CAP}). Delete one first.`
            : err.message
        );
      } else {
        setServerError(
          err instanceof Error ? err.message : 'Something went wrong.'
        );
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <label
          htmlFor="saved-prompt-name"
          className="text-sm font-medium text-gray-700"
        >
          Name
        </label>
        <input
          id="saved-prompt-name"
          type="text"
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            setServerError(null);
          }}
          placeholder="e.g. QBR prep"
          maxLength={200}
          aria-invalid={(showErrors && !name.trim()) || undefined}
          className={`h-9 rounded-lg border bg-white px-3 text-sm text-gray-900 outline-hidden placeholder:text-gray-400 focus:border-brand-500 ${
            showErrors && !name.trim() ? 'border-red-400' : 'border-gray-300'
          }`}
        />
        {showErrors && !name.trim() && (
          <p className="text-xs text-red-600">Give the prompt a name.</p>
        )}
      </div>

      <div className="flex flex-col gap-1.5">
        <label
          htmlFor="saved-prompt-text"
          className="text-sm font-medium text-gray-700"
        >
          Prompt text
        </label>
        <textarea
          id="saved-prompt-text"
          value={promptText}
          onChange={(e) => {
            setPromptText(e.target.value);
            setServerError(null);
          }}
          placeholder="What should the assistant do with this prompt…"
          rows={6}
          aria-invalid={(showErrors && !promptText.trim()) || undefined}
          className={`rounded-lg border bg-white px-3 py-2 text-sm leading-relaxed text-gray-900 outline-hidden placeholder:text-gray-400 focus:border-brand-500 ${
            showErrors && !promptText.trim()
              ? 'border-red-400'
              : 'border-gray-300'
          }`}
        />
        {showErrors && !promptText.trim() && (
          <p className="text-xs text-red-600">
            Prompt text can&apos;t be empty.
          </p>
        )}
      </div>

      {serverError && (
        <p
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700"
        >
          {serverError}
        </p>
      )}

      <div className="flex justify-end gap-2 border-t border-gray-100 pt-4">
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
          {submitting ? 'Saving…' : isEdit ? 'Save changes' : 'Create prompt'}
        </button>
      </div>
    </form>
  );
}
