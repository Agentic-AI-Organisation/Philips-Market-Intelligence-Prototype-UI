export interface ToastAction {
  label: string;
  onClick: () => void;
}

export interface ToastItem {
  id: number;
  kind: 'success' | 'error' | 'warning';
  title: string;
  description?: string;
  action?: ToastAction;
}

type PushToast = (item: ToastItem) => void;

const subscribers = new Set<PushToast>();
let nextId = 1;

export function emitToast(item: Omit<ToastItem, 'id'>): number {
  const id = nextId++;
  const full: ToastItem = { ...item, id };
  subscribers.forEach((push) => push(full));
  return id;
}

export function subscribeToasts(push: PushToast): () => void {
  subscribers.add(push);
  return () => {
    subscribers.delete(push);
  };
}

/** Minimal toast bus (the app has no sonner dependency). Safe to render <Toaster /> in multiple places. */
export const toast = {
  success: (
    title: string,
    opts?: { description?: string; action?: ToastAction }
  ) => emitToast({ kind: 'success', title, ...opts }),
  error: (
    title: string,
    opts?: { description?: string; action?: ToastAction }
  ) => emitToast({ kind: 'error', title, ...opts }),
  warning: (
    title: string,
    opts?: { description?: string; action?: ToastAction }
  ) => emitToast({ kind: 'warning', title, ...opts }),
};
