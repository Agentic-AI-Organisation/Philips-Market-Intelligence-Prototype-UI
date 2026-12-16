import type { LucideIcon } from 'lucide-react';

export interface ToastAction {
  label: string;
  onClick: () => void;
}

export interface ToastItem {
  id: number;
  kind: 'success' | 'error' | 'warning' | 'info';
  title: string;
  description?: string;
  action?: ToastAction;
  /** How long it stays on screen, in ms (default 6000). */
  duration?: number;
  /**
   * Every toast shows bottom-right. 'plain' (default): white card.
   * 'prominent': coloured card with an icon — for feedback on an action the
   * user must notice (e.g. subscribe/unsubscribe).
   */
  variant?: 'plain' | 'prominent';
  /** Icon for a prominent toast; defaults to one per kind. */
  icon?: LucideIcon;
  /**
   * Colour only, not meaning: fills a corner toast with colour instead of
   * the plain white card. 'success' is green (e.g. something was created),
   * 'danger' is red (e.g. something was deleted). Screen readers still
   * announce it by its kind (a success stays a polite status, not an alert).
   */
  tone?: 'success' | 'danger';
}

type ToastOptions = Pick<
  ToastItem,
  'description' | 'action' | 'duration' | 'variant' | 'icon' | 'tone'
>;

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
  success: (title: string, opts?: ToastOptions) =>
    emitToast({ kind: 'success', title, ...opts }),
  error: (title: string, opts?: ToastOptions) =>
    emitToast({ kind: 'error', title, ...opts }),
  warning: (title: string, opts?: ToastOptions) =>
    emitToast({ kind: 'warning', title, ...opts }),
  info: (title: string, opts?: ToastOptions) =>
    emitToast({ kind: 'info', title, ...opts }),
};
