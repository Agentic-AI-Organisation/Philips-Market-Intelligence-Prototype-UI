import { Pencil } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

interface RenameChatDialogProps {
  open: boolean;
  initialTitle: string;
  busy?: boolean;
  onCancel: () => void;
  onSubmit: (title: string) => void;
}

const MAX_TITLE_LENGTH = 60;

/**
 * Portalled rename modal for a chat. Trims on submit and enforces the
 * API's 1–60 character rule client-side (the backend 422s otherwise).
 */
export function RenameChatDialog({
  open,
  initialTitle,
  busy,
  onCancel,
  onSubmit,
}: RenameChatDialogProps) {
  const [value, setValue] = useState(initialTitle);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setValue(initialTitle);
      setTimeout(() => {
        inputRef.current?.focus({ preventScroll: true });
        inputRef.current?.select();
      }, 50);
    }
  }, [open, initialTitle]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onCancel();
      }
    };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [open, onCancel]);

  if (!open || typeof document === 'undefined') return null;

  const trimmed = value.trim();
  const valid = trimmed.length >= 1 && trimmed.length <= MAX_TITLE_LENGTH;

  return createPortal(
    <div
      className="fixed inset-0 z-[700] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Rename chat"
    >
      <div
        className="absolute inset-0 bg-slate-900/40 backdrop-blur-xs transition-opacity"
        onClick={onCancel}
        aria-hidden="true"
      />
      <div className="relative w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-brand-50 flex items-center justify-center text-brand-600">
            <Pencil className="w-3.5 h-3.5" />
          </div>
          <h2 className="text-base font-semibold text-slate-900">Rename chat</h2>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (valid && !busy) onSubmit(trimmed);
          }}
        >
          <input
            ref={inputRef}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            maxLength={MAX_TITLE_LENGTH}
            placeholder="Chat name"
            className="mt-3.5 w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-sm text-slate-900 outline-hidden transition-all placeholder-slate-400 focus:bg-white focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20"
          />
          <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-400">
            <span>Enter a new title for this conversation</span>
            <span>
              {trimmed.length}/{MAX_TITLE_LENGTH}
            </span>
          </div>

          <div className="mt-4 flex justify-end gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={onCancel}
              className="rounded-xl border border-slate-200 px-3.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy || !valid}
              className="rounded-xl bg-brand-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-brand-700 active:bg-brand-800 disabled:opacity-50 transition-all shadow-xs shadow-brand-500/20"
            >
              {busy ? 'Saving…' : 'Save'}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
}
