import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Info,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

import { subscribeToasts, type ToastItem } from './toast';

const DEFAULT_DURATION_MS = 6000;

const KIND_STYLES: Record<ToastItem['kind'], string> = {
  success: 'border-success-200',
  error: 'border-danger-200',
  warning: 'border-warning-200',
  info: 'border-gray-200',
};

/** Corner toasts with a tone: coloured card and text. */
const TONE_CORNER: Record<
  NonNullable<ToastItem['tone']>,
  { card: string; title: string; description: string }
> = {
  success: {
    card: 'border-success-200 bg-success-50',
    title: 'text-success-800',
    description: 'text-success-700',
  },
  danger: {
    card: 'border-danger-200 bg-danger-50',
    title: 'text-danger-800',
    description: 'text-danger-700',
  },
};

/** Prominent colours for a tone (the icon still follows the kind). */
const TONE_PROMINENT = { success: 'success', danger: 'error' } as const;

/** Prominent toasts: tinted card, coloured icon + title. */
const PROMINENT_STYLES: Record<
  ToastItem['kind'],
  { card: string; icon: string; title: string; Icon: LucideIcon }
> = {
  success: {
    card: 'border-success-200 bg-success-50',
    icon: 'text-success-600',
    title: 'text-success-900',
    Icon: CheckCircle2,
  },
  error: {
    card: 'border-danger-200 bg-danger-50',
    icon: 'text-danger-600',
    title: 'text-danger-900',
    Icon: AlertCircle,
  },
  warning: {
    card: 'border-warning-200 bg-warning-50',
    icon: 'text-warning-600',
    title: 'text-warning-900',
    Icon: AlertTriangle,
  },
  // e.g. "Unsubscribed" — information blue, distinct from success/error.
  info: {
    card: 'border-info-200 bg-info-50',
    icon: 'text-info-600',
    title: 'text-info-900',
    Icon: Info,
  },
};

export function Toaster() {
  const [items, setItems] = useState<ToastItem[]>([]);

  useEffect(
    () =>
      subscribeToasts((item) => {
        setItems((prev) => [...prev.slice(-3), item]);
        setTimeout(() => {
          setItems((prev) => prev.filter((t) => t.id !== item.id));
        }, item.duration ?? DEFAULT_DURATION_MS);
      }),
    []
  );

  if (items.length === 0 || typeof document === 'undefined') return null;

  const dismiss = (id: number) =>
    setItems((prev) => prev.filter((t) => t.id !== id));

  const actionButton = (item: ToastItem) =>
    item.action && (
      <button
        type="button"
        onClick={() => {
          item.action?.onClick();
          dismiss(item.id);
        }}
        className="mt-1.5 text-sm font-medium text-brand-700 hover:underline"
      >
        {item.action.label}
      </button>
    );

  const prominent = (item: ToastItem) => {
    const style = item.tone
      ? {
          ...PROMINENT_STYLES[TONE_PROMINENT[item.tone]],
          Icon: PROMINENT_STYLES[item.kind].Icon,
        }
      : PROMINENT_STYLES[item.kind];
    const Icon = item.icon ?? style.Icon;
    return (
      <div
        key={item.id}
        role={item.kind === 'error' ? 'alert' : 'status'}
        data-variant="prominent"
        className={`flex items-start gap-3 rounded-card border px-4 py-3 shadow-raised ${style.card}`}
      >
        <Icon
          size={20}
          aria-hidden="true"
          className={`mt-0.5 shrink-0 ${style.icon}`}
        />
        <div className="min-w-0 flex-1">
          <p className={`text-sm font-semibold ${style.title}`}>{item.title}</p>
          {item.description && (
            <p className="mt-0.5 text-sm text-gray-600">{item.description}</p>
          )}
          {actionButton(item)}
        </div>
        <button
          type="button"
          onClick={() => dismiss(item.id)}
          aria-label="Dismiss notification"
          className="-m-1 shrink-0 rounded-md p-1 text-gray-400 outline-hidden hover:bg-black/5 hover:text-gray-600 focus-visible:ring-2 focus-visible:ring-brand-500"
        >
          <X size={14} aria-hidden="true" />
        </button>
      </div>
    );
  };

  const plain = (item: ToastItem) => {
    const tone = item.tone ? TONE_CORNER[item.tone] : null;
    return (
      <div
        key={item.id}
        role={item.kind === 'error' ? 'alert' : 'status'}
        className={`rounded-card border px-4 py-3 shadow-raised ${
          tone ? tone.card : `bg-surface ${KIND_STYLES[item.kind]}`
        }`}
      >
        <p
          className={`text-sm font-medium ${tone ? tone.title : 'text-gray-900'}`}
        >
          {item.title}
        </p>
        {item.description && (
          <p
            className={`mt-0.5 text-sm ${
              tone ? tone.description : 'text-gray-500'
            }`}
          >
            {item.description}
          </p>
        )}
        {actionButton(item)}
      </div>
    );
  };

  return createPortal(
    // One stack, bottom-right, newest last. bottom-24: just above the
    // floating AI Assistant button (bottom-6, 56px high), so a toast sits in
    // view instead of on top of it.
    <div className="fixed right-6 bottom-24 z-[800] flex w-96 max-w-[calc(100vw-3rem)] flex-col gap-2">
      {items.map((item) =>
        item.variant === 'prominent' ? prominent(item) : plain(item)
      )}
    </div>,
    document.body
  );
}
