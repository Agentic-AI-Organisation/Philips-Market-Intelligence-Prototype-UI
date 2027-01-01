import { X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { ApiError } from '~/api/client';
import { promptsApi } from '~/api/prompts';
import { toast } from '~/components/admin/toast';
import { useAppQueryClient } from '~/utils/useCachedQuery';

interface SavePromptDialogProps {
  text: string;
  onClose: () => void;
}

/** Save a chat question as a saved prompt. Centered dialog over the chat. */
export function SavePromptDialog({ text, onClose }: SavePromptDialogProps) {
  const [name, setName] = useState('');
  const [promptText, setPromptText] = useState(text);
  const [showErrors, setShowErrors] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    nameRef.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const queryClient = useAppQueryClient();

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setShowErrors(true);
    if (!name.trim() || !promptText.trim()) return;
    setSubmitting(true);
    setServerError(null);
    try {
      await promptsApi.createSavedPrompt({
        name: name.trim(),
        prompt_text: promptText.trim(),
      });
      // The Prompt library's Saved tab is cached: show the new prompt there.
      void queryClient.invalidateQueries({ queryKey: ['savedPrompts'] });
      toast.success('Prompt saved');
      onClose();
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        const isGeneric =
          !err.message || err.message.includes('status code 409');
        setServerError(
          isGeneric
            ? 'Saved prompt limit reached (15). Delete one first.'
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

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Save prompt"
    >
      <div
        className="absolute inset-0 bg-black/30"
        onClick={onClose}
        aria-hidden="true"
      />
      <div className="relative w-full max-w-md rounded-2xl border border-gray-200 bg-white p-5 shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-base font-semibold text-gray-900">Save prompt</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close save prompt dialog"
            className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-600"
          >
            <X size={18} />
          </button>
        </div>

        <form
          onSubmit={handleSubmit}
          noValidate
          className="flex flex-col gap-4"
        >
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="save-prompt-name"
              className="text-sm font-medium text-gray-700"
            >
              Name
            </label>
            <input
              ref={nameRef}
              id="save-prompt-name"
              type="text"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setServerError(null);
              }}
              placeholder="e.g. Quarterly financial summary"
              maxLength={200}
              aria-invalid={(showErrors && !name.trim()) || undefined}
              className={`h-9 rounded-lg border bg-white px-3 text-sm text-gray-900 outline-hidden placeholder:text-gray-400 focus:border-brand-500 ${
                showErrors && !name.trim()
                  ? 'border-red-400'
                  : 'border-gray-300'
              }`}
            />
            {showErrors && !name.trim() && (
              <p className="text-xs text-red-600">Give the prompt a name.</p>
            )}
          </div>

          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="save-prompt-text"
              className="text-sm font-medium text-gray-700"
            >
              Prompt
            </label>
            <textarea
              id="save-prompt-text"
              value={promptText}
              onChange={(e) => {
                setPromptText(e.target.value);
                setServerError(null);
              }}
              rows={4}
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

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-600 hover:bg-gray-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-50"
            >
              {submitting ? 'Saving…' : 'Save'}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
}
