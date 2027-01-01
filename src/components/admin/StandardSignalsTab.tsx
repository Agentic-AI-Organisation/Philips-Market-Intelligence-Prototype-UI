import { Columns3, Pencil, Plus, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';

import { ApiError } from '~/api/client';
import { generationJobIdOf } from '~/api/signalGenerationMapping';
import { standardSignalsApi, type StandardSignal } from '~/api/standardSignals';
import {
  STANDARD_SIGNAL_TITLE_MAX,
  buildStandardSignalUpdate,
  sortStandardSignals,
} from '~/api/standardSignalsMapping';
import { LoadingIndicator } from '~/components/LoadingIndicator';
import { SignalGenerationBadge } from '~/components/columns/SignalGenerationBadge';
import {
  signalGenerationTracker,
  useSignalGeneration,
} from '~/components/columns/signalGenerationTracker';
import { AccessDeniedPanel } from '~/views/Settings';
import {
  SCHEDULING_ADMIN_ROLE,
  accessDeniedMessage,
  isAccessDenied,
  useIsSchedulingAdmin,
} from '~/utils/adminRole';
import { formatRelative, formatUtc } from '~/utils/scheduleTime';
import { useAppQueryClient, useCachedQuery } from '~/utils/useCachedQuery';

import { ConfirmDialog } from './ConfirmDialog';
import { Sheet } from './Sheet';
import { toast } from './toast';

/**
 * Admin CRUD for the standard signal catalog — the smart columns every user
 * sees on the Accounts table (and can subscribe to by email). Delete is a
 * soft delete on the backend (is_active=false). There is no restore option
 * and no Active/Deleted status shown here.
 */
export function StandardSignalsTab() {
  const isAdmin = useIsSchedulingAdmin();
  const {
    data: signals,
    loading,
    error,
    reload: reloadSignals,
  } = useCachedQuery<StandardSignal[]>({
    queryKey: ['standardSignalsAdmin'],
    queryFn: () => standardSignalsApi.list(),
    errorMessage: (err) =>
      isAccessDenied(err)
        ? accessDeniedMessage(SCHEDULING_ADMIN_ROLE)
        : err instanceof Error
          ? err.message
          : 'Failed to load smart columns',
  });
  // A change here also changes the standard columns users can add on the
  // Accounts page, whose column config is cached too.
  const queryClient = useAppQueryClient();
  const revalidate = () => {
    reloadSignals();
    void queryClient.invalidateQueries({ queryKey: ['signalConfig'] });
  };
  // Columns regenerating for every account (just created / prompt changed).
  const generation = useSignalGeneration();
  const generatingByTitle = useMemo(
    () => new Map(generation.jobs.map((j) => [j.title, j])),
    [generation.jobs]
  );

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<StandardSignal | null>(null);
  const [deleting, setDeleting] = useState<StandardSignal | null>(null);
  const [pendingIds, setPendingIds] = useState<Set<number>>(new Set());

  const sorted = useMemo(() => sortStandardSignals(signals ?? []), [signals]);

  if (isAdmin === false) {
    return <AccessDeniedPanel role={SCHEDULING_ADMIN_ROLE} />;
  }

  function openCreate() {
    setEditing(null);
    setFormOpen(true);
  }

  function openEdit(row: StandardSignal) {
    setEditing(row);
    setFormOpen(true);
  }

  // Marks the row busy, calls the API, toasts the outcome and always
  // re-fetches so the list matches the server.
  async function deleteRow(row: StandardSignal) {
    setPendingIds((prev) => new Set(prev).add(row.id));
    try {
      await standardSignalsApi.delete(row.id);
      toast.success(`Deleted “${row.signal_title}”`, {
        description: 'It is now hidden from every user.',
      });
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        toast.error('This smart column no longer exists');
      } else if (isAccessDenied(err)) {
        toast.error("You don't have admin access", {
          description: accessDeniedMessage(SCHEDULING_ADMIN_ROLE),
        });
      } else {
        toast.error("Couldn't delete smart column", {
          description: err instanceof Error ? err.message : undefined,
        });
      }
    } finally {
      setPendingIds((prev) => {
        const next = new Set(prev);
        next.delete(row.id);
        return next;
      });
      revalidate();
    }
  }

  return (
    <section
      aria-labelledby="smart-columns-heading"
      className="flex flex-col gap-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-gray-200 bg-white p-5">
        <div className="flex flex-col gap-1">
          <h2
            id="smart-columns-heading"
            className="text-base font-semibold text-gray-900"
          >
            Standard columns
          </h2>
          <p className="text-xs text-gray-500">
            Standard signals shown to every user on the Accounts table.{' '}
            {signals && (
              <span className="font-medium text-gray-700">
                {sorted.length} {sorted.length === 1 ? 'column' : 'columns'}
              </span>
            )}
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="flex items-center gap-2 rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700"
        >
          <Plus size={16} aria-hidden="true" />
          New standard column
        </button>
      </div>

      {error && (!signals || signals.length === 0) ? (
        <p
          role="alert"
          className="rounded-xl border border-gray-200 bg-white px-6 py-12 text-center text-sm text-red-700"
        >
          Couldn&apos;t load smart columns. {error}
        </p>
      ) : loading && !signals ? (
        <div className="flex flex-col gap-3">
          <LoadingIndicator label="Loading smart columns…" />
          {Array.from({ length: 3 }).map((_, i) => (
            <div
              key={i}
              className="rounded-xl border border-gray-200 bg-white p-5"
            >
              <div className="h-4 w-48 animate-pulse rounded bg-gray-100" />
              <div className="mt-2 h-4 w-full animate-pulse rounded bg-gray-100" />
            </div>
          ))}
        </div>
      ) : sorted.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-gray-300 bg-white px-6 py-14 text-center">
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-gray-100 text-gray-500">
            <Columns3 size={20} aria-hidden="true" />
          </span>
          <p className="text-sm font-medium text-gray-900">
            No smart columns yet
          </p>
          <button
            type="button"
            onClick={openCreate}
            className="flex items-center gap-2 rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-600 hover:bg-gray-50"
          >
            <Plus size={16} aria-hidden="true" />
            New standard column
          </button>
        </div>
      ) : (
        <ul className="rise-in-stagger flex flex-col gap-3">
          {sorted.map((row) => {
            const pending = pendingIds.has(row.id);
            const generating = generatingByTitle.get(row.signal_title);
            return (
              <li
                key={row.id}
                className="rounded-xl border border-gray-200 bg-white p-4"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex min-w-0 flex-1 items-center gap-2">
                    <p className="truncate text-sm font-medium text-gray-900">
                      {row.signal_title}
                    </p>
                    {generating && <SignalGenerationBadge job={generating} />}
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    {pending && (
                      <span
                        aria-live="polite"
                        className="mr-1 text-xs text-gray-500"
                      >
                        Saving…
                      </span>
                    )}
                    <button
                      type="button"
                      disabled={pending}
                      onClick={() => openEdit(row)}
                      aria-label={`Edit ${row.signal_title}`}
                      className="rounded-lg p-1.5 text-gray-500 hover:bg-gray-100 hover:text-gray-700 disabled:opacity-50"
                    >
                      <Pencil size={16} />
                    </button>
                    <button
                      type="button"
                      disabled={pending}
                      onClick={() => setDeleting(row)}
                      aria-label={`Delete ${row.signal_title}`}
                      className="rounded-lg p-1.5 text-gray-500 hover:bg-red-50 hover:text-red-700 disabled:opacity-50"
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                </div>
                <p className="mt-1 line-clamp-3 text-sm leading-relaxed text-gray-600">
                  {row.signal_prompt}
                </p>
                <p
                  className="mt-2 text-xs text-gray-400"
                  title={formatUtc(row.updated_at)}
                >
                  Updated {formatRelative(row.updated_at)}
                </p>
              </li>
            );
          })}
        </ul>
      )}

      <Sheet
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? 'Edit standard column' : 'New standard column'}
      >
        {formOpen && (
          <StandardSignalForm
            key={editing?.id ?? 'new'}
            editing={editing}
            onCancel={() => setFormOpen(false)}
            onSaved={() => {
              revalidate();
              setFormOpen(false);
            }}
          />
        )}
      </Sheet>

      <ConfirmDialog
        open={deleting !== null}
        title={`Delete “${deleting?.signal_title ?? ''}”?`}
        confirmLabel="Delete smart column"
        onCancel={() => setDeleting(null)}
        onConfirm={() => {
          const row = deleting;
          setDeleting(null);
          if (row) void deleteRow(row);
        }}
      >
        <p>
          The column disappears from every user&apos;s Accounts table and from
          their email notification options.
        </p>
      </ConfirmDialog>
    </section>
  );
}

function StandardSignalForm({
  editing,
  onCancel,
  onSaved,
}: {
  editing: StandardSignal | null;
  onCancel: () => void;
  onSaved: () => void;
}) {
  const [title, setTitle] = useState(editing?.signal_title ?? '');
  const [prompt, setPrompt] = useState(editing?.signal_prompt ?? '');
  const [showErrors, setShowErrors] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  const titleMissing = !title.trim();
  const promptMissing = !prompt.trim();
  const promptChanged =
    editing !== null && prompt.trim() !== editing.signal_prompt;

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setShowErrors(true);
    if (titleMissing || promptMissing) return;
    setSubmitting(true);
    setServerError(null);
    try {
      if (editing) {
        const payload = buildStandardSignalUpdate(editing, title, prompt);
        const saved =
          Object.keys(payload).length > 0
            ? await standardSignalsApi.update(editing.id, payload)
            : null;
        // A prompt change regenerates the column for every account right
        // away; progress shows here and on the Accounts table.
        const jobId = generationJobIdOf(saved);
        const savedTitle = saved?.signal_title ?? title.trim();
        if (jobId) signalGenerationTracker.track(jobId, savedTitle);
        toast.success('Smart column updated', {
          description: jobId
            ? 'Generating new results for every account now.'
            : payload.signal_prompt
              ? 'Results will refresh on the next signal generation run.'
              : undefined,
        });
      } else {
        const created = await standardSignalsApi.create({
          signal_title: title.trim(),
          signal_prompt: prompt.trim(),
        });
        const jobId = generationJobIdOf(created);
        if (jobId) {
          signalGenerationTracker.track(
            jobId,
            created?.signal_title ?? title.trim()
          );
        }
        toast.success('Smart column created', {
          description: jobId
            ? 'It appears on the Accounts table now; results are generating for every account.'
            : 'It appears on the Accounts table now; results fill in on the next signal generation run.',
        });
      }
      onSaved();
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        // A 409 can be a duplicate title or a duplicate prompt — show the
        // backend's reason instead of assuming it was the title.
        const generic = !err.message || /status code \d+/.test(err.message);
        setServerError(
          generic
            ? 'A standard column with this title or prompt already exists. Use a different title or prompt.'
            : err.message
        );
      } else if (err instanceof ApiError && err.status === 404) {
        toast.error('This smart column no longer exists');
        onSaved();
      } else if (isAccessDenied(err)) {
        setServerError(accessDeniedMessage(SCHEDULING_ADMIN_ROLE));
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
          htmlFor="smart-column-title"
          className="text-sm font-medium text-gray-700"
        >
          Column title
        </label>
        <input
          id="smart-column-title"
          type="text"
          value={title}
          onChange={(e) => {
            setTitle(e.target.value);
            setServerError(null);
          }}
          placeholder="e.g. C-Suite Change"
          maxLength={STANDARD_SIGNAL_TITLE_MAX}
          aria-invalid={(showErrors && titleMissing) || undefined}
          aria-describedby="smart-column-title-hint"
          className={`h-9 rounded-lg border bg-white px-3 text-sm text-gray-900 outline-hidden placeholder:text-gray-400 focus:border-brand-500 ${
            showErrors && titleMissing ? 'border-red-400' : 'border-gray-300'
          }`}
        />
        <p id="smart-column-title-hint" className="text-xs text-gray-500">
          Shown as the column header for every user. {title.length}/
          {STANDARD_SIGNAL_TITLE_MAX}
        </p>
        {showErrors && titleMissing && (
          <p className="text-xs text-red-600">Give the column a title.</p>
        )}
      </div>

      <div className="flex flex-col gap-1.5">
        <label
          htmlFor="smart-column-prompt"
          className="text-sm font-medium text-gray-700"
        >
          Prompt
        </label>
        <textarea
          id="smart-column-prompt"
          value={prompt}
          onChange={(e) => {
            setPrompt(e.target.value);
            setServerError(null);
          }}
          placeholder="What should the agent look for on each account…"
          rows={8}
          aria-invalid={(showErrors && promptMissing) || undefined}
          className={`rounded-lg border bg-white px-3 py-2 text-sm leading-relaxed text-gray-900 outline-hidden placeholder:text-gray-400 focus:border-brand-500 ${
            showErrors && promptMissing ? 'border-red-400' : 'border-gray-300'
          }`}
        />
        {showErrors && promptMissing && (
          <p className="text-xs text-red-600">Prompt can&apos;t be empty.</p>
        )}
        {promptChanged && !promptMissing && (
          <p
            role="note"
            className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800"
          >
            Changing the prompt clears this column&apos;s current results on
            every account until signals are generated again.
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
          {submitting
            ? 'Saving…'
            : editing
              ? 'Save changes'
              : 'Create smart column'}
        </button>
      </div>
    </form>
  );
}
