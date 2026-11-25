import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

import { subscribeToasts, type ToastItem } from './toast';

const KIND_STYLES: Record<ToastItem['kind'], string> = {
  success: 'border-green-200',
  error: 'border-red-200',
  warning: 'border-amber-200',
};

export function Toaster() {
  const [items, setItems] = useState<ToastItem[]>([]);

  useEffect(
    () =>
      subscribeToasts((item) => {
        setItems((prev) => [...prev.slice(-3), item]);
        setTimeout(() => {
          setItems((prev) => prev.filter((t) => t.id !== item.id));
        }, 6000);
      }),
    []
  );

  if (items.length === 0 || typeof document === 'undefined') return null;

  return createPortal(
    <div className="fixed right-6 bottom-6 z-[800] flex w-96 max-w-[calc(100vw-3rem)] flex-col gap-2">
      {items.map((item) => (
        <div
          key={item.id}
          role={item.kind === 'error' ? 'alert' : 'status'}
          className={`rounded-xl border bg-white px-4 py-3 shadow-lg ${KIND_STYLES[item.kind]}`}
        >
          <p className="text-sm font-medium text-gray-900">{item.title}</p>
          {item.description && (
            <p className="mt-0.5 text-sm text-gray-500">{item.description}</p>
          )}
          {item.action && (
            <button
              type="button"
              onClick={() => {
                item.action?.onClick();
                setItems((prev) => prev.filter((t) => t.id !== item.id));
              }}
              className="mt-1.5 text-sm font-medium text-brand-700 hover:underline"
            >
              {item.action.label}
            </button>
          )}
        </div>
      ))}
    </div>,
    document.body
  );
}
