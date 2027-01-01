import {
  ChevronDown,
  GripVertical,
  Loader2,
  Pencil,
  Plus,
  Search,
  Trash2,
  UserRound,
  Users,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';

import { ApiError } from '~/api/client';
import { personalSignalsApi, type PersonalSignal } from '~/api/personalSignals';
import { PERSONAL_SIGNAL_TITLE_MAX } from '~/api/personalSignalsMapping';
import { generationJobIdOf } from '~/api/signalGenerationMapping';
import { signalTypeLabel } from '~/api/signals';
import { buildStandardSignalUpdate } from '~/api/standardSignalsMapping';
import { Sheet } from '~/components/admin/Sheet';
import { toast } from '~/components/admin/toast';
import {
  ColumnHeaderMenu,
  type ColumnMenuAction,
} from '~/components/columns/ColumnHeaderMenu';
import { signalGenerationTracker } from '~/components/columns/signalGenerationTracker';
import {
  columnKey,
  type ColumnKind,
  type ViewColumnOption,
} from '~/components/columns/useViewColumns';

export interface ColumnsManagerState {
  options: ViewColumnOption[];
  pending: ReadonlySet<string>;
  isLoading: boolean;
  error: string | null;
  reload: () => void;
  toggle: (id: number, kind: ColumnKind, show: boolean) => void;
}

interface Props {
  open: boolean;
  onClose: () => void;
  /** null = "All accounts". */
  viewId: string | null;
  /** Non-null: open directly into the edit form for this column, bypassing
   * the list (the table header's own "Edit" action opens it this way). */
  editing: PersonalSignal | null;
  /** Called after a column is created, edited, shown or hidden — refetch
   * the table (and, for create/edit, its notification subscriptions). The
   * form keeps its loader up until a returned promise settles. */
  onSaved: () => void | Promise<void>;
  columns: ColumnsManagerState;
  /** Title -> the caller's own full personal-column record, from the
   * table's currently-loaded rows — Edit/Delete need the row-level `id`
   * (not the option's signal_group_id) to call the right endpoint. */
  personalByTitle: ReadonlyMap<string, PersonalSignal>;
  /** The table's own visible, correctly-ordered titles — orders the
   * "currently shown" section the same way the table itself is ordered. */
  orderedVisibleTitles: readonly string[];
  /** Drags a visible row to a new position — the same function the table
   * header's own column drag uses, so both stay in sync. */
  reorderColumn: (from: string, to: string, place: 'before' | 'after') => void;
  onEditPersonal: (signal: PersonalSignal) => void;
  onDeletePersonal: (signal: PersonalSignal) => void;
}

/**
 * Single "Columns" panel for the Accounts table: one searchable list of
 * every standard and personal column together, each with a checkbox for
 * "in this scope" and (while visible) a drag handle for order — replaces
 * the old tabbed Standard/Custom sheet. Works identically for "All
 * accounts" and every saved view; a column's visibility here only ever
 * applies to the current scope, never any other view.
 */
export function ColumnsManager({
  open,
  onClose,
  viewId,
  editing,
  onSaved,
  columns,
  personalByTitle,
  orderedVisibleTitles,
  reorderColumn,
  onEditPersonal,
  onDeletePersonal,
}: Props) {
  const [creating, setCreating] = useState(false);
  const [query, setQuery] = useState('');
  useEffect(() => {
    if (!open) {
      setCreating(false);
      setQuery('');
    }
  }, [open]);

  const isEditing = editing !== null;
  const showForm = isEditing || creating;

  const byTitle = useMemo(() => {
    const m = new Map<string, ViewColumnOption>();
    for (const o of columns.options) m.set(o.title, o);
    return m;
  }, [columns.options]);

  const visible = useMemo(() => {
    const seen = new Set<string>();
    const ordered: ViewColumnOption[] = [];
    for (const title of orderedVisibleTitles) {
      const o = byTitle.get(title);
      if (o && o.visible && !seen.has(title)) {
        seen.add(title);
        ordered.push(o);
      }
    }
    // Anything visible but not yet reflected in the table's own order
    // (e.g. just shown, before its refetch lands) — append at the end.
    for (const o of columns.options) {
      if (o.visible && !seen.has(o.title)) {
        seen.add(o.title);
        ordered.push(o);
      }
    }
    return ordered;
  }, [byTitle, orderedVisibleTitles, columns.options]);

  const available = useMemo(
    () => columns.options.filter((o) => !o.visible),
    [columns.options]
  );

  const q = query.trim().toLowerCase();
  const visibleFiltered = q
    ? visible.filter((o) => o.title.toLowerCase().includes(q))
    : visible;
  const availableFiltered = q
    ? available.filter((o) => o.title.toLowerCase().includes(q))
    : available;
  // Split so it's immediately clear which options are shared (standard)
  // vs. the caller's own (personal), instead of one mixed list.
  const availableStandard = availableFiltered.filter(
    (o) => o.kind === 'standard'
  );
  const availablePersonal = availableFiltered.filter(
    (o) => o.kind === 'personal'
  );

  const [dragging, setDragging] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<{
    title: string;
    place: 'before' | 'after';
  } | null>(null);
  const canDrag = !q && visibleFiltered.length > 1;

  const scopeLabel = viewId ? 'this view' : 'All accounts';

  const description = isEditing
    ? 'Edit your smart column. Only you can see your personal columns.'
    : creating
      ? 'Create your own smart column. Only you can see it.'
      : `Choose which columns appear in ${scopeLabel}.`;

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={
        showForm
          ? isEditing
            ? 'Edit column'
            : 'New personal signal'
          : 'Columns'
      }
      description={description}
    >
      {open && showForm && (
        <PersonalSignalForm
          key={editing?.id ?? 'new'}
          editing={editing}
          viewId={viewId}
          onCancel={() => {
            setCreating(false);
            onClose();
          }}
          onSaved={async () => {
            await onSaved();
            setCreating(false);
            onClose();
          }}
        />
      )}
      {open && !showForm && (
        <div className="flex flex-col gap-4">
          <div className="relative">
            <Search
              size={15}
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-ink-muted"
            />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search columns…"
              aria-label="Search columns"
              className="h-9 w-full rounded-control border border-line-strong bg-surface pr-3 pl-8 text-sm text-ink outline-hidden transition-colors duration-fast ease-standard placeholder:text-ink-muted focus:border-brand-500"
            />
          </div>

          {columns.error ? (
            <div className="flex flex-col items-start gap-2 py-2">
              <p role="alert" className="text-sm text-danger-700">
                {columns.error}
              </p>
              <button
                type="button"
                onClick={columns.reload}
                className="rounded-control border border-line-strong px-3 py-1.5 text-xs font-medium text-ink-secondary transition-colors duration-fast ease-standard hover:bg-gray-50"
              >
                Retry
              </button>
            </div>
          ) : columns.isLoading && columns.options.length === 0 ? (
            <div role="status" className="flex flex-col gap-2">
              <span className="sr-only">Loading columns…</span>
              {Array.from({ length: 5 }).map((_, i) => (
                <div
                  key={i}
                  aria-hidden="true"
                  className="h-9 animate-pulse rounded-control bg-surface-muted"
                />
              ))}
            </div>
          ) : (
            <div className="flex flex-col gap-5">
              <section className="flex flex-col gap-2">
                <p className="text-xs font-medium text-ink-muted">
                  In {scopeLabel} ({visibleFiltered.length})
                </p>
                {visibleFiltered.length === 0 ? (
                  <p className="py-1 text-sm text-ink-muted">
                    {q
                      ? 'No columns match.'
                      : `No columns added to ${scopeLabel} yet.`}
                  </p>
                ) : (
                  <ul
                    aria-label={`Columns in ${scopeLabel}`}
                    className="flex flex-col divide-y divide-line rounded-card border border-line shadow-card"
                  >
                    {visibleFiltered.map((option) => {
                      const k = columnKey(option.kind, option.id);
                      const busy = columns.pending.has(k);
                      const dropHere =
                        dropTarget?.title === option.title &&
                        dragging !== option.title
                          ? dropTarget.place
                          : null;
                      return (
                        <li
                          key={k}
                          draggable={canDrag}
                          onDragStart={(e) => {
                            setDragging(option.title);
                            e.dataTransfer.effectAllowed = 'move';
                            e.dataTransfer.setData('text/plain', option.title);
                          }}
                          onDragOver={(e) => {
                            if (!dragging || dragging === option.title) return;
                            e.preventDefault();
                            e.dataTransfer.dropEffect = 'move';
                            const rect =
                              e.currentTarget.getBoundingClientRect();
                            const place =
                              e.clientY < rect.top + rect.height / 2
                                ? 'before'
                                : 'after';
                            if (
                              dropTarget?.title !== option.title ||
                              dropTarget.place !== place
                            ) {
                              setDropTarget({ title: option.title, place });
                            }
                          }}
                          onDrop={(e) => {
                            e.preventDefault();
                            if (
                              dragging &&
                              dropTarget?.title === option.title
                            ) {
                              reorderColumn(
                                dragging,
                                option.title,
                                dropTarget.place
                              );
                            }
                            setDragging(null);
                            setDropTarget(null);
                          }}
                          onDragEnd={() => {
                            setDragging(null);
                            setDropTarget(null);
                          }}
                          className={`relative ${dragging === option.title ? 'opacity-40' : ''}`}
                        >
                          {dropHere && (
                            <span
                              aria-hidden="true"
                              className={`pointer-events-none absolute inset-x-0 z-10 h-0.5 bg-brand-500 ${
                                dropHere === 'before' ? '-top-px' : '-bottom-px'
                              }`}
                            />
                          )}
                          <div className="flex items-center gap-1 pr-2 transition-colors duration-fast ease-standard hover:bg-gray-50">
                            {canDrag && (
                              <span
                                title="Drag to reorder"
                                className="flex shrink-0 cursor-grab text-line-strong active:cursor-grabbing"
                              >
                                <GripVertical size={14} aria-hidden="true" />
                              </span>
                            )}
                            <ColumnRow
                              option={option}
                              busy={busy}
                              disabled={busy}
                              onToggle={(show) =>
                                columns.toggle(option.id, option.kind, show)
                              }
                              trailing={(() => {
                                if (option.kind !== 'personal')
                                  return undefined;
                                const full = personalByTitle.get(option.title);
                                return full ? (
                                  <RowActions
                                    signal={full}
                                    onEdit={onEditPersonal}
                                    onDelete={onDeletePersonal}
                                  />
                                ) : undefined;
                              })()}
                            />
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>

              <section className="flex flex-col gap-3 border-t border-line pt-4">
                <p className="text-xs font-medium text-ink-muted">
                  Available to add ({availableFiltered.length})
                </p>
                {availableFiltered.length === 0 ? (
                  <p className="py-1 text-sm text-ink-muted">
                    {q ? 'No columns match.' : 'Nothing hidden right now.'}
                  </p>
                ) : (
                  <div className="flex flex-col gap-4">
                    {availableStandard.length > 0 && (
                      <div className="flex flex-col gap-2">
                        <p className="flex items-center gap-1.5 text-xs font-medium text-ink-muted">
                          <Users size={12} aria-hidden="true" />
                          Standard ({availableStandard.length})
                        </p>
                        <AvailableList
                          options={availableStandard}
                          pending={columns.pending}
                          onToggle={(option, show) =>
                            columns.toggle(option.id, option.kind, show)
                          }
                          listLabel="Available standard columns"
                        />
                      </div>
                    )}
                    {availablePersonal.length > 0 && (
                      <div className="flex flex-col gap-2">
                        <p className="flex items-center gap-1.5 text-xs font-medium text-ink-muted">
                          <UserRound size={12} aria-hidden="true" />
                          Personal ({availablePersonal.length})
                        </p>
                        <AvailableList
                          options={availablePersonal}
                          pending={columns.pending}
                          onToggle={(option, show) =>
                            columns.toggle(option.id, option.kind, show)
                          }
                          listLabel="Available personal columns"
                        />
                      </div>
                    )}
                  </div>
                )}
              </section>

              <button
                type="button"
                onClick={() => setCreating(true)}
                className="flex items-center justify-center gap-2 rounded-control border border-brand-200 bg-brand-50 px-4 py-2.5 text-sm font-medium text-brand-700 shadow-card transition-[background-color,box-shadow] duration-fast ease-standard hover:bg-brand-100 hover:shadow-raised focus-visible:ring-2 focus-visible:ring-brand-500"
              >
                <Plus size={16} aria-hidden="true" />
                New personal signal
              </button>
            </div>
          )}
        </div>
      )}
    </Sheet>
  );
}

function ColumnRow({
  option,
  busy,
  disabled,
  onToggle,
  trailing,
}: {
  option: ViewColumnOption;
  busy: boolean;
  disabled: boolean;
  onToggle: (show: boolean) => void;
  trailing?: React.ReactNode;
}) {
  const label =
    option.kind === 'standard' ? signalTypeLabel(option.title) : option.title;
  return (
    <label
      className={`flex min-w-0 flex-1 items-center gap-3 py-2.5 pl-2 text-sm text-ink ${
        disabled ? 'cursor-wait' : 'cursor-pointer'
      }`}
    >
      <input
        type="checkbox"
        checked={option.visible}
        disabled={disabled}
        onChange={(e) => onToggle(e.target.checked)}
        className="h-4 w-4 shrink-0 accent-brand-600"
      />
      <span
        className="shrink-0 text-ink-muted"
        title={
          option.kind === 'personal' ? 'Personal column' : 'Standard column'
        }
      >
        {option.kind === 'personal' ? (
          <UserRound size={14} aria-label="Personal column" />
        ) : (
          <Users size={14} aria-label="Standard column" />
        )}
      </span>
      <span className="min-w-0 flex-1 truncate" title={label}>
        {label}
      </span>
      {busy && (
        <Loader2
          size={14}
          className="shrink-0 animate-spin text-ink-muted"
          aria-label="Saving"
        />
      )}
      {trailing}
    </label>
  );
}

function RowActions({
  signal,
  onEdit,
  onDelete,
}: {
  signal: PersonalSignal;
  onEdit: (signal: PersonalSignal) => void;
  onDelete: (signal: PersonalSignal) => void;
}) {
  const actions: ColumnMenuAction[] = [
    {
      label: 'Edit',
      icon: Pencil,
      onSelect: () => onEdit(signal),
    },
    {
      label: 'Delete',
      icon: Trash2,
      danger: true,
      onSelect: () => onDelete(signal),
    },
  ];
  return <ColumnHeaderMenu label={signal.signal_title} actions={actions} />;
}

function AvailableList({
  options,
  pending,
  onToggle,
  listLabel = 'Available columns',
}: {
  options: ViewColumnOption[];
  pending: ReadonlySet<string>;
  onToggle: (option: ViewColumnOption, show: boolean) => void;
  listLabel?: string;
}) {
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
  const toggleExpanded = (k: string) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(k)) next.delete(k);
      else next.add(k);
      return next;
    });

  return (
    <ul
      aria-label={listLabel}
      className="flex flex-col divide-y divide-line rounded-card border border-line shadow-card"
    >
      {options.map((option) => {
        const k = columnKey(option.kind, option.id);
        const busy = pending.has(k);
        const isOpen = expanded.has(k);
        const promptId = `available-column-prompt-${k}`;
        return (
          <li key={k}>
            <div className="flex items-center gap-1 pr-2 transition-colors duration-fast ease-standard hover:bg-gray-50">
              <ColumnRow
                option={option}
                busy={busy}
                disabled={busy}
                onToggle={(show) => onToggle(option, show)}
              />
              <button
                type="button"
                onClick={() => toggleExpanded(k)}
                aria-expanded={isOpen}
                aria-controls={promptId}
                aria-label={`${isOpen ? 'Hide' : 'Show'} instructions for ${option.title}`}
                className="shrink-0 rounded-control p-1 text-ink-muted outline-hidden transition-colors duration-fast ease-standard hover:bg-gray-100 hover:text-ink-secondary focus-visible:ring-2 focus-visible:ring-brand-500"
              >
                <ChevronDown
                  size={16}
                  aria-hidden="true"
                  className={`transition-transform duration-base ease-standard ${isOpen ? 'rotate-180' : ''}`}
                />
              </button>
            </div>
            {isOpen && (
              <div
                id={promptId}
                className="animate-collapse-in px-3 pb-3 pl-10"
              >
                <p className="mb-1 text-xs font-medium text-ink-muted">
                  Instructions
                </p>
                {option.prompt ? (
                  <p className="rounded-control border border-line bg-surface-muted p-2.5 text-xs leading-relaxed whitespace-pre-wrap break-words text-ink-secondary">
                    {option.prompt}
                  </p>
                ) : (
                  <p className="text-xs text-ink-muted">
                    No instructions available for this column.
                  </p>
                )}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function PersonalSignalForm({
  editing,
  viewId,
  onCancel,
  onSaved,
}: {
  editing: PersonalSignal | null;
  /** Scopes a brand-new signal to just this view (null = "All accounts")
   * — ignored when editing an existing one. */
  viewId: string | null;
  onCancel: () => void;
  onSaved: () => void | Promise<void>;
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
    const label = title.trim();
    try {
      if (editing) {
        const payload = buildStandardSignalUpdate(editing, title, prompt);
        if (Object.keys(payload).length > 0) {
          const saved = await personalSignalsApi.update(editing.id, payload);
          // A changed prompt re-generates the column for every account —
          // poll that run so the new output fills in without a reload.
          const jobId = generationJobIdOf(saved);
          if (jobId) signalGenerationTracker.track(jobId, label);
        }
        toast.success('Smart column updated');
      } else {
        const created = await personalSignalsApi.create({
          signal_title: label,
          signal_prompt: prompt.trim(),
          view_id: viewId,
        });
        // The backend starts generating the new column for every account
        // right away (generation_job_id on each returned row) — poll it so
        // results fill in as accounts finish, no page refresh needed.
        const jobId = generationJobIdOf(created);
        if (jobId) signalGenerationTracker.track(jobId, label);
        toast.success(`Created “${label}”`, {
          description: viewId
            ? 'It’s now a column on this view — only you can see it, and only here.'
            : 'It’s now a column on your Accounts table.',
        });
      }
      // Stay on "Creating…" until the table has the new column — the form
      // closes only once it's really there (its cells then show
      // "Generating…" until each account's result lands).
      await onSaved();
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        toast.error('This smart column no longer exists');
        await onSaved();
      } else if (
        err instanceof ApiError &&
        (err.status === 401 || err.status === 403)
      ) {
        setServerError(
          "You don't have access to create smart columns. Ask your administrator for access."
        );
      } else if (err instanceof ApiError && err.status === 0) {
        setServerError("Couldn't reach the server. Try again.");
      } else if (
        err instanceof ApiError &&
        err.status === 409 &&
        (!err.message || /status code \d+/.test(err.message))
      ) {
        setServerError(
          'A column with this title or prompt already exists. Use a different title or prompt.'
        );
      } else {
        setServerError(
          err instanceof Error && err.message
            ? err.message
            : 'Something went wrong.'
        );
      }
    } finally {
      setSubmitting(false);
    }
  }

  const titleInvalid = showErrors && titleMissing;

  return (
    <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <label
          htmlFor="personal-column-title"
          className="text-sm font-medium text-ink-secondary"
        >
          Title
        </label>
        <input
          id="personal-column-title"
          type="text"
          value={title}
          onChange={(e) => {
            setTitle(e.target.value);
            setServerError(null);
          }}
          placeholder="e.g. Imaging Equipment Upgrades"
          maxLength={PERSONAL_SIGNAL_TITLE_MAX}
          aria-invalid={titleInvalid || undefined}
          aria-describedby="personal-column-title-hint"
          className={`h-9 rounded-control border bg-surface px-3 text-sm text-ink outline-hidden transition-colors duration-fast ease-standard placeholder:text-ink-muted focus:border-brand-500 ${
            titleInvalid ? 'border-danger-400' : 'border-line-strong'
          }`}
        />
        <p id="personal-column-title-hint" className="text-xs text-ink-muted">
          Shown as the column header. {title.length}/{PERSONAL_SIGNAL_TITLE_MAX}
        </p>
        {showErrors && titleMissing && (
          <p className="text-xs text-danger-600">Give the column a title.</p>
        )}
      </div>

      <div className="flex flex-col gap-1.5">
        <label
          htmlFor="personal-column-prompt"
          className="text-sm font-medium text-ink-secondary"
        >
          Instructions
        </label>
        <textarea
          id="personal-column-prompt"
          value={prompt}
          onChange={(e) => {
            setPrompt(e.target.value);
            setServerError(null);
          }}
          placeholder="What should the Agents look for on each account…"
          rows={8}
          aria-invalid={(showErrors && promptMissing) || undefined}
          className={`rounded-control border bg-surface px-3 py-2 text-sm leading-relaxed text-ink outline-hidden transition-colors duration-fast ease-standard placeholder:text-ink-muted focus:border-brand-500 ${
            showErrors && promptMissing
              ? 'border-danger-400'
              : 'border-line-strong'
          }`}
        />
        {showErrors && promptMissing && (
          <p className="text-xs text-danger-600">
            Instructions can&apos;t be empty.
          </p>
        )}
        <p className="text-xs text-ink-muted">
          {editing
            ? 'Changing the instructions clears this column’s current results until every account is researched again.'
            : 'After you create it, it appears as a column on your Accounts table. Results fill in as each account is researched.'}
        </p>
        {promptChanged && !promptMissing && (
          <p
            role="note"
            className="rounded-control border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800"
          >
            Saving will clear this column&apos;s current results until they are
            generated again.
          </p>
        )}
      </div>

      {serverError && (
        <p
          role="alert"
          className="rounded-control border border-danger-200 bg-danger-50 p-3 text-sm text-danger-700"
        >
          {serverError}
        </p>
      )}

      <div className="flex justify-end gap-2 border-t border-line pt-4">
        <button
          type="button"
          onClick={onCancel}
          className="rounded-control border border-line-strong px-4 py-2 text-sm font-medium text-ink-secondary transition-colors duration-fast ease-standard hover:bg-gray-50"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={submitting}
          className="rounded-control bg-brand-600 px-4 py-2 text-sm font-medium text-white shadow-card transition-[background-color,box-shadow] duration-fast ease-standard hover:bg-brand-700 hover:shadow-raised disabled:cursor-not-allowed disabled:opacity-50 disabled:shadow-none disabled:hover:bg-brand-600"
        >
          {submitting ? (
            <span className="inline-flex items-center gap-1.5">
              <Loader2 size={14} className="animate-spin" aria-hidden="true" />
              {editing ? 'Saving…' : 'Creating…'}
            </span>
          ) : editing ? (
            'Save changes'
          ) : (
            'Create smart column'
          )}
        </button>
      </div>
    </form>
  );
}
