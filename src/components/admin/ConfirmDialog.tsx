import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  children: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  busy?: boolean;
  /** Confirm button text while busy. Default "Saving…". */
  busyLabel?: string;
  onCancel: () => void;
  onConfirm: () => void;
}

/**
 * Shared confirmation step for state-changing actions. Portalled above
 * sheets with a matching fade/pop; Cancel is focused by default so keyboard
 * confirmation can't misfire, and Escape/backdrop cancel. Cancelling animates
 * out first; confirming acts immediately.
 */
export function ConfirmDialog({
  open,
  title,
  children,
  confirmLabel,
  cancelLabel = 'Cancel',
  busy,
  busyLabel = 'Saving…',
  onCancel,
  onConfirm,
}: ConfirmDialogProps) {
  const [leaving, setLeaving] = useState(false);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const onCancelRef = useRef(onCancel);
  onCancelRef.current = onCancel;
  const timeoutRef = useRef<number | null>(null);

  // Same stale-state guard as Sheet: reset synchronously on reopen so one
  // frame of the exit animation never flashes before the enter animation.
  const wasOpenRef = useRef(open);
  if (open && !wasOpenRef.current) {
    setLeaving(false);
  }
  wasOpenRef.current = open;

  const requestCancel = useCallback(() => {
    if (busy) return;
    setLeaving(true);
    if (timeoutRef.current !== null) {
      window.clearTimeout(timeoutRef.current);
    }
    timeoutRef.current = window.setTimeout(() => {
      onCancelRef.current();
    }, 150);
  }, [busy]);

  useEffect(() => {
    if (!open) return;
    cancelRef.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        // Capture phase + stop: the sheet underneath also listens for
        // Escape on document — without this both dialogs would close.
        e.stopPropagation();
        requestCancel();
      }
    };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [open, requestCancel]);

  useEffect(
    () => () => {
      if (timeoutRef.current !== null) {
        window.clearTimeout(timeoutRef.current);
      }
    },
    []
  );

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[700] flex items-center justify-center p-4"
      role="alertdialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className={`absolute inset-0 bg-gray-900/40 ${leaving ? 'overlay-exit' : 'overlay-enter'}`}
        onClick={requestCancel}
        aria-hidden="true"
      />
      <div
        className={`relative max-h-[85vh] w-full max-w-md overflow-y-auto rounded-xl border border-gray-200 bg-white p-5 shadow-xl ${
          leaving ? 'dialog-exit' : 'dialog-enter'
        }`}
      >
        <h2 className="text-base font-semibold text-gray-900">{title}</h2>
        <div className="mt-2 text-sm text-gray-600">{children}</div>
        <div className="mt-4 flex justify-end gap-2">
          <button
            ref={cancelRef}
            type="button"
            disabled={busy}
            onClick={requestCancel}
            className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-600 hover:bg-gray-50 disabled:opacity-50"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-50"
          >
            {busy ? busyLabel : confirmLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
