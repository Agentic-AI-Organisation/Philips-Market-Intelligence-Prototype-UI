import { MessageSquarePlus, Pencil, Plus, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';

import { ApiError } from '~/api/client';
import {
  promptsApi,
  type SystemPrompt,
  type UpdateSystemPromptPayload,
} from '~/api/prompts';
import { LoadingIndicator } from '~/components/LoadingIndicator';
import { AccessDeniedPanel } from '~/views/Settings';
import {
  SCHEDULING_ADMIN_ROLE,
  accessDeniedMessage,
  isAccessDenied,
  useIsChatAdmin,
} from '~/utils/adminRole';

import { ConfirmDialog } from './ConfirmDialog';
import { Sheet } from './Sheet';
import { toast } from './toast';

const QUICK_PROMPT_CAP = 3;

export function SystemPromptsTab() {
  const chatAdmin = useIsChatAdmin();
  const [prompts, setPrompts] = useState<SystemPrompt[] | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshKey, setRefreshKey] = useState(0);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<SystemPrompt | null>(null);
  const [deleting, setDeleting] = useState<SystemPrompt | null>(null);
  const [pendingQuick, setPendingQuick] = useState<Set<number>>(new Set());

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    promptsApi
      .listSystemPrompts()
      .then((list) => {
        if (cancelled) return;
        setPrompts(list);
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(
          isAccessDenied(err)
            ? accessDeniedMessage(SCHEDULING_ADMIN_ROLE)
            : err instanceof Error
              ? err.message
              : 'Failed to load system prompts'
        );
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [refreshKey]);

  if (chatAdmin === false) {
    return <AccessDeniedPanel role={SCHEDULING_ADMIN_ROLE} />;
  }

  const revalidate = () => setRefreshKey((k) => k + 1);
  const quickCount = (prompts ?? []).filter((p) => p.is_quick_prompt).length;

  function openCreate() {
    setEditing(null);
    setFormOpen(true);
  }

  function openEdit(row: SystemPrompt) {
    setEditing(row);
    setFormOpen(true);
  }

  async function toggleQuick(row: SystemPrompt, enabled: boolean) {
    if (enabled && quickCount >= QUICK_PROMPT_CAP) {
      toast.warning('Quick prompt limit reached', {
        description: 'Turn one off first.',
      });
      return;
    }
    setPendingQuick((prev) => new Set(prev).add(row.id));
    try {
      await promptsApi.setQuickPrompt(row.id, enabled);
      revalidate();
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        toast.warning('Quick prompt limit reached', {
          description: 'Turn one off first.',
        });
      } else if (isAccessDenied(err)) {
        toast.error("You don't have admin access", {
          description: accessDeniedMessage(SCHEDULING_ADMIN_ROLE),
        });
      } else {
        toast.error("Couldn't update quick prompt", {
          description: err instanceof Error ? err.message : undefined,
        });
      }
      revalidate();
    } finally {
      setPendingQuick((prev) => {
        const next = new Set(prev);
        next.delete(row.id);
        return next;
      });
    }
  }

  async function confirmDelete() {
    if (!deleting) return;
    const row = deleting;
    setDeleting(null);
    try {
      await promptsApi.deleteSystemPrompt(row.id);
      toast.success(`Deleted “${row.name}”`);
      revalidate();
    } catch (err) {
      if (isAccessDenied(err)) {
        toast.error("You don't have admin access", {
          description: accessDeniedMessage(SCHEDULING_ADMIN_ROLE),
        });
      } else {
        toast.error("Couldn't delete prompt", {
          description: err instanceof Error ? err.message : undefined,
        });
      }
      revalidate();
    }
  }

  return (
    <section
      aria-labelledby="system-prompts-heading"
      className="flex flex-col gap-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-gray-200 bg-white p-5">
        <div className="flex flex-col gap-1">
          <h2
            id="system-prompts-heading"
            className="text-base font-semibold text-gray-900"
          >
            System prompts
          </h2>
          <p className="text-xs text-gray-500">
            <span
              className={
                quickCount >= QUICK_PROMPT_CAP
                  ? 'inline-flex items-center rounded-full bg-amber-50 px-2 py-0.5 font-medium text-amber-700 ring-1 ring-inset ring-amber-600/20'
                  : 'font-medium text-gray-700'
              }
            >
              {quickCount}/{QUICK_PROMPT_CAP} quick prompts selected
            </span>
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="flex items-center gap-2 rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700"
        >
          <Plus size={16} aria-hidden="true" />
          New prompt
        </button>
      </div>

      {error && (!prompts || prompts.length === 0) ? (
        <p
          role="alert"
          className="rounded-xl border border-gray-200 bg-white px-6 py-12 text-center text-sm text-red-700"
        >
          Couldn&apos;t load system prompts. {error}
        </p>
      ) : loading && !prompts ? (
        <div className="flex flex-col gap-3">
          <LoadingIndicator label="Loading system prompts…" />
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
      ) : prompts?.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-gray-300 bg-white px-6 py-14 text-center">
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-gray-100 text-gray-500">
            <MessageSquarePlus size={20} aria-hidden="true" />
          </span>
          <div className="flex flex-col gap-1">
            <p className="text-sm font-medium text-gray-900">
              No system prompts yet
            </p>
          </div>
          <button
            type="button"
            onClick={openCreate}
            className="flex items-center gap-2 rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-600 hover:bg-gray-50"
          >
            <Plus size={16} aria-hidden="true" />
            New prompt
          </button>
        </div>
      ) : (
        <ul className="rise-in-stagger flex flex-col gap-3">
          {prompts?.map((row) => (
            <li
              key={row.id}
              className="rounded-xl border border-gray-200 bg-white p-4"
            >
              <div className="flex items-center justify-between gap-3">
                <p className="min-w-0 flex-1 truncate text-sm font-medium text-gray-900">
                  {row.name}
                </p>
                <div className="flex shrink-0 items-center gap-1">
                  <span className="mr-1 inline-flex items-center gap-1.5">
                    <QuickSwitch
                      checked={row.is_quick_prompt}
                      disabled={pendingQuick.has(row.id)}
                      onChange={(checked) => toggleQuick(row, checked)}
                      label={`Quick prompt for ${row.name}`}
                    />
                    <span className="text-xs text-gray-500">
                      {pendingQuick.has(row.id) ? 'Saving…' : 'Quick prompt'}
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => openEdit(row)}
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
              <p className="mt-1 line-clamp-3 text-sm leading-relaxed text-gray-600">
                {row.prompt_text}
              </p>
            </li>
          ))}
        </ul>
      )}

      <PromptFormSheet
        open={formOpen}
        onClose={() => setFormOpen(false)}
        editing={editing}
        onSaved={revalidate}
      />

      <ConfirmDialog
        open={deleting !== null}
        title={`Delete “${deleting?.name ?? ''}”?`}
        confirmLabel="Delete prompt"
        onCancel={() => setDeleting(null)}
        onConfirm={() => void confirmDelete()}
      >
        <p>
          This removes the prompt outright, there&apos;s no undo. Chats already
          sent are unaffected.
        </p>
      </ConfirmDialog>
    </section>
  );
}

function QuickSwitch({
  checked,
  disabled,
  onChange,
  label,
}: {
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors disabled:opacity-50 ${
        checked ? 'bg-brand-600' : 'bg-gray-200'
      }`}
    >
      <span
        className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
          checked ? 'translate-x-6' : 'translate-x-1'
        }`}
      />
    </button>
  );
}

function PromptFormSheet({
  open,
  onClose,
  editing,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  editing: SystemPrompt | null;
  onSaved: () => void;
}) {
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={editing ? 'Edit system prompt' : 'New system prompt'}
    >
      {open && (
        <PromptForm
          key={editing?.id ?? 'new'}
          editing={editing}
          onCancel={onClose}
          onSaved={async () => {
            onSaved();
            onClose();
          }}
        />
      )}
    </Sheet>
  );
}

function PromptForm({
  editing,
  onCancel,
  onSaved,
}: {
  editing: SystemPrompt | null;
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
        const payload: UpdateSystemPromptPayload = {};
        if (name.trim() !== editing.name) payload.name = name.trim();
        if (promptText.trim() !== editing.prompt_text)
          payload.prompt_text = promptText.trim();
        if (Object.keys(payload).length > 0) {
          await promptsApi.updateSystemPrompt(editing.id, payload);
        }
        toast.success('Prompt updated');
      } else {
        await promptsApi.createSystemPrompt({
          name: name.trim(),
          prompt_text: promptText.trim(),
        });
        toast.success('Prompt created');
      }
      onSaved();
      onCancel();
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        toast.error('This prompt no longer exists');
        onSaved();
        onCancel();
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
          htmlFor="prompt-name"
          className="text-sm font-medium text-gray-700"
        >
          Name
        </label>
        <input
          id="prompt-name"
          type="text"
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            setServerError(null);
          }}
          placeholder="e.g. Hospital & bed footprint"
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
          htmlFor="prompt-text"
          className="text-sm font-medium text-gray-700"
        >
          Prompt text
        </label>
        <textarea
          id="prompt-text"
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
