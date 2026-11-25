import { useState } from 'react';

import { ApiError } from '~/api/client';
import { personalSignalsApi, type PersonalSignal } from '~/api/personalSignals';
import {
  PERSONAL_SIGNAL_TITLE_MAX,
  findTitleConflict,
} from '~/api/personalSignalsMapping';
import { buildStandardSignalUpdate } from '~/api/standardSignalsMapping';
import { Sheet } from '~/components/admin/Sheet';
import { toast } from '~/components/admin/toast';

import {
  StandardSignalsList,
  type StandardSignalsListProps,
} from './StandardSignalsList';

export type SignalsTab = 'custom' | 'standard';

const TABS: { id: SignalsTab; label: string }[] = [
  { id: 'custom', label: 'Custom Columns' },
  { id: 'standard', label: 'Standard Columns' },
];

interface Props {
  open: boolean;
  tab: SignalsTab;
  onTabChange: (tab: SignalsTab) => void;
  /** Custom tab: null = create a new column. */
  editing: PersonalSignal | null;
  /** Every column title the user already has (standard + personal, shown or hidden). */
  existingTitles: Iterable<string>;
  onClose: () => void;
  /** Called after a custom column is saved — refetch the table. */
  onSaved: () => void;
  /** Standard tab: show/hide state for the standard smart columns. */
  standard: StandardSignalsListProps;
}

/**
 * Single "Signals" panel for the Accounts table: create/edit the user's own
 * smart columns (Custom Signals) and show/hide the standard ones (Standard
 * Signals).
 */
export function SignalsSheet({
  open,
  tab,
  onTabChange,
  editing,
  existingTitles,
  onClose,
  onSaved,
  standard,
}: Props) {
  // Editing a personal column (header ⋮ → Edit): just the form, no tabs.
  const isEditing = editing !== null;
  const description = isEditing
    ? 'Edit your smart column. Only you can see your personal columns.'
    : tab === 'standard'
      ? 'Choose which standard columns you see. Only your view changes.'
      : 'Create your own smart column. Only you can see it.';

  const form = (
    <PersonalSignalForm
      key={editing?.id ?? 'new'}
      editing={editing}
      existingTitles={[...existingTitles]}
      onCancel={onClose}
      onSaved={() => {
        onSaved();
        onClose();
      }}
    />
  );

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={isEditing ? 'Edit column' : 'Columns'}
      description={description}
    >
      {open && isEditing && form}
      {open && !isEditing && (
        <div className="flex flex-col gap-5">
          <div
            role="tablist"
            aria-label="Column types"
            className="flex gap-1 rounded-lg bg-gray-100 p-1"
          >
            {TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                id={`signals-tab-${t.id}`}
                aria-selected={tab === t.id}
                aria-controls={`signals-panel-${t.id}`}
                onClick={() => onTabChange(t.id)}
                className={`flex-1 rounded-md px-3 py-1.5 text-sm font-medium whitespace-nowrap transition-colors outline-hidden focus-visible:ring-2 focus-visible:ring-brand-500 ${
                  tab === t.id
                    ? 'bg-white text-gray-900 shadow-xs'
                    : 'text-gray-500 hover:text-gray-900'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div
            role="tabpanel"
            id={`signals-panel-${tab}`}
            aria-labelledby={`signals-tab-${tab}`}
          >
            {tab === 'custom' ? form : <StandardSignalsList {...standard} />}
          </div>
        </div>
      )}
    </Sheet>
  );
}

function PersonalSignalForm({
  editing,
  existingTitles,
  onCancel,
  onSaved,
}: {
  editing: PersonalSignal | null;
  existingTitles: string[];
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
  const conflict = findTitleConflict(
    title,
    existingTitles,
    editing?.signal_title
  );
  const promptChanged =
    editing !== null && prompt.trim() !== editing.signal_prompt;

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setShowErrors(true);
    if (titleMissing || promptMissing || conflict) return;
    setSubmitting(true);
    setServerError(null);
    const label = title.trim();
    try {
      if (editing) {
        const payload = buildStandardSignalUpdate(editing, title, prompt);
        if (Object.keys(payload).length > 0) {
          await personalSignalsApi.update(editing.id, payload);
        }
        toast.success('Smart column updated');
      } else {
        await personalSignalsApi.create({
          signal_title: label,
          signal_prompt: prompt.trim(),
        });
        toast.success(`Created “${label}”`, {
          description: 'It’s now a column on your Accounts table.',
        });
      }
      onSaved();
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        toast.error('This smart column no longer exists');
        onSaved();
      } else if (
        err instanceof ApiError &&
        (err.status === 401 || err.status === 403)
      ) {
        setServerError(
          "You don't have access to create smart columns. Ask your administrator for access."
        );
      } else if (err instanceof ApiError && err.status === 0) {
        setServerError("Couldn't reach the server. Try again.");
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

  const titleInvalid = showErrors && (titleMissing || conflict !== null);

  return (
    <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <label
          htmlFor="personal-column-title"
          className="text-sm font-medium text-gray-700"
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
          className={`h-9 rounded-lg border bg-white px-3 text-sm text-gray-900 outline-hidden placeholder:text-gray-400 focus:border-brand-500 ${
            titleInvalid ? 'border-red-400' : 'border-gray-300'
          }`}
        />
        <p id="personal-column-title-hint" className="text-xs text-gray-500">
          Shown as the column header. {title.length}/{PERSONAL_SIGNAL_TITLE_MAX}
        </p>
        {showErrors && titleMissing && (
          <p className="text-xs text-red-600">Give the column a title.</p>
        )}
        {showErrors && conflict && (
          <p className="text-xs text-red-600">
            You already have a column named “{conflict}”. Choose a different
            title.
          </p>
        )}
      </div>

      <div className="flex flex-col gap-1.5">
        <label
          htmlFor="personal-column-prompt"
          className="text-sm font-medium text-gray-700"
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
          className={`rounded-lg border bg-white px-3 py-2 text-sm leading-relaxed text-gray-900 outline-hidden placeholder:text-gray-400 focus:border-brand-500 ${
            showErrors && promptMissing ? 'border-red-400' : 'border-gray-300'
          }`}
        />
        {showErrors && promptMissing && (
          <p className="text-xs text-red-600">
            Instructions can&apos;t be empty.
          </p>
        )}
        <p className="text-xs text-gray-500">
          {editing
            ? 'Changing the instructions clears this column’s current results until every account is researched again.'
            : 'After you create it, it appears as a column on your Accounts table. Results fill in as each account is researched.'}
        </p>
        {promptChanged && !promptMissing && (
          <p
            role="note"
            className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800"
          >
            Saving will clear this column&apos;s current results until they are
            generated again.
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
