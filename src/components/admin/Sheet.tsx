import { X } from 'lucide-react';
import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';

interface SheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
}

const EXIT_MS = 180;

export interface SheetHandle {
  requestClose: () => void;
}

/**
 * Right slide-over panel, portalled to document.body so it always anchors to
 * the viewport (immune to any ancestor stacking/transform context) and masks
 * the topbar. Slides in on open and back out on close before unmounting;
 * callers key content to reset state. Exposes requestClose so embedded
 * buttons (e.g. a form Cancel) animate out exactly like ✕/backdrop/Escape.
 */
export const Sheet = forwardRef<SheetHandle, SheetProps>(function Sheet(
  { open, onClose, title, description, children, footer, wide },
  ref
) {
  const [leaving, setLeaving] = useState(false);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const timeoutRef = useRef<number | null>(null);
  const leavingRef = useRef(false);
  const panelRef = useRef<HTMLElement>(null);

  // Reset synchronously on reopen: the component instance persists across
  // open/close cycles, and a stale `leaving` would flash one frame of the
  // exit animation before the enter animation starts.
  const wasOpenRef = useRef(open);
  if (open && !wasOpenRef.current) {
    leavingRef.current = false;
    setLeaving(false);
  }
  wasOpenRef.current = open;

  const requestClose = useCallback(() => {
    console.log('requestClose', leavingRef.current);
    if (leavingRef.current) return;
    leavingRef.current = true;
    setLeaving(true);
    if (timeoutRef.current !== null) {
      window.clearTimeout(timeoutRef.current);
    }
    timeoutRef.current = window.setTimeout(() => {
      onCloseRef.current();
    }, EXIT_MS);
  }, []);

  useImperativeHandle(ref, () => ({ requestClose }), [requestClose]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') requestClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, requestClose]);

  useEffect(
    () => () => {
      if (timeoutRef.current !== null) {
        window.clearTimeout(timeoutRef.current);
      }
    },
    []
  );

  useEffect(() => {
    if (open && !leaving) panelRef.current?.focus({ preventScroll: true });
  }, [open, leaving]);

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[600] flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className={`absolute inset-0 bg-gray-900/40 ${leaving ? 'overlay-exit' : 'overlay-enter'}`}
        onClick={requestClose}
        aria-hidden="true"
      />
      <aside
        ref={panelRef}
        tabIndex={-1}
        className={`relative flex h-full max-h-screen w-full flex-col bg-white shadow-xl outline-hidden ${
          wide ? 'sm:max-w-2xl' : 'sm:max-w-lg'
        } ${leaving ? 'sheet-exit' : 'sheet-enter'}`}
      >
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-gray-200 p-5">
          <div>
            <h2 className="text-base font-semibold text-gray-900">{title}</h2>
            {description && (
              <p className="mt-0.5 text-sm text-gray-500">{description}</p>
            )}
          </div>
          <button
            type="button"
            onClick={requestClose}
            aria-label="Close panel"
            className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-600"
          >
            <X size={18} />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-5">{children}</div>
        {footer && (
          <div className="flex shrink-0 justify-end gap-2 border-t border-gray-100 p-4">
            {footer}
          </div>
        )}
      </aside>
    </div>,
    document.body
  );
});
