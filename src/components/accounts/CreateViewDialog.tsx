import { LayoutGrid } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { accountViewsApi } from '~/api/accountViews';
import { ApiError } from '~/api/client';

const MAX_NAME_LENGTH = 100;

/** What the new view starts with; "current" until the user picks otherwise. */
type StartWith = 'current' | 'empty';

const START_OPTIONS: { value: StartWith; label: string }[] = [
  { value: 'current', label: 'Start with current view' },
  { value: 'empty', label: 'Start empty' },
];

interface CreateViewDialogProps {
  open: boolean;
  /** The view open when "New view" was clicked: null = the main "All
   * accounts" list. "Start with current view" copies its accounts. */
  sourceViewId: string | null;
  onClose: () => void;
  /** Called with the newly created view's id — the caller should switch to
   * it right away, rather than leaving whatever view was active. */
  onCreated: (viewId: string) => void;
}

/**
 * "New view" dialog — a name, and what it starts with: "Start with current
 * view" (selected by default) or "Start empty".
 *
 * "Current view" copies the accounts of the view on screen (sourceViewId):
 * from the main "All accounts" list that is every account the user can see;
 * from a saved view, only that view's accounts.
 */
export function CreateViewDialog({
  open,
  sourceViewId,
  onClose,
  onCreated,
}: CreateViewDialogProps) {
  const [name, setName] = useState('');
  const [startWith, setStartWith] = useState<StartWith>('current');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setName('');
      setStartWith('current');
      setError(null);
      setTimeout(() => inputRef.current?.focus({ preventScroll: true }), 50);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) {
        e.stopPropagation();
        onClose();
      }
    };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [open, busy, onClose]);

  if (!open || typeof document === 'undefined') return null;

  const trimmed = name.trim();
  const valid = trimmed.length >= 1 && trimmed.length <= MAX_NAME_LENGTH;

  async function submit() {
    if (!valid || busy) return;
    setBusy(true);
    setError(null);
    try {
      const created = await accountViewsApi.createView({
        name: trimmed,
        sourceViewId: sourceViewId ?? undefined,
        startEmpty: startWith === 'empty',
      });
      onCreated(created.view_id);
      onClose();
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : err instanceof Error
            ? err.message
            : 'Something went wrong — try again.'
      );
    } finally {
      setBusy(false);
    }
  }

  return createPortal(
    <div
      className="fixed inset-0 z-[700] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="New view"
    >
      <div
        className="absolute inset-0 bg-slate-900/40 backdrop-blur-xs transition-opacity"
        onClick={() => !busy && onClose()}
        aria-hidden="true"
      />
      <div className="relative w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl">
        <div className="flex items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-brand-50 text-brand-600">
            <LayoutGrid className="h-3.5 w-3.5" />
          </div>
          <h2 className="text-base font-semibold text-slate-900">New view</h2>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <input
            ref={inputRef}
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={MAX_NAME_LENGTH}
            placeholder="View name"
            aria-label="View name"
            className="mt-3.5 w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-sm text-slate-900 outline-hidden transition-all placeholder-slate-400 focus:border-brand-500 focus:bg-white focus:ring-2 focus:ring-brand-500/20"
          />

          <fieldset className="mt-3">
            {/* Not shown; still names the two options for screen readers. */}
            <legend className="sr-only">Accounts in this view</legend>
            {/* Side by side, one row. */}
            <div className="grid grid-cols-2 gap-2">
              {START_OPTIONS.map((option) => {
                const checked = startWith === option.value;
                return (
                  <label
                    key={option.value}
                    // No border: the radio shows the choice, a light grey on hover.
                    className="flex cursor-pointer items-center gap-2 rounded-xl px-3 py-2 text-sm transition-colors hover:bg-slate-100"
                  >
                    <input
                      type="radio"
                      name="start-with"
                      value={option.value}
                      checked={checked}
                      onChange={() => setStartWith(option.value)}
                      className="h-4 w-4 shrink-0 border-gray-300 text-brand-600 focus:ring-brand-500"
                    />
                    <span className="font-medium text-slate-800">
                      {option.label}
                    </span>
                  </label>
                );
              })}
            </div>
          </fieldset>

          {error && (
            <p role="alert" className="mt-2 text-xs text-red-600">
              {error}
            </p>
          )}

          <div className="mt-4 flex justify-end gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={onClose}
              className="rounded-xl border border-slate-200 px-3.5 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50 disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy || !valid}
              className="rounded-xl bg-brand-600 px-4 py-1.5 text-xs font-medium text-white shadow-xs shadow-brand-500/20 transition-all hover:bg-brand-700 active:bg-brand-800 disabled:opacity-50"
            >
              {busy ? 'Creating…' : 'Create view'}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
}
