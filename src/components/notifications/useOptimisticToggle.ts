import { BellOff, BellRing } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from 'react';

import { ApiError } from '~/api/client';
import { toast } from '~/components/admin/toast';

const NO_ACCESS_TITLE = "You don't have access to notification settings";

/**
 * Subscribe/unsubscribe feedback is a prominent (coloured) toast, shown only
 * briefly. Errors are prominent too but keep the default duration (they may
 * carry a Retry action).
 */
export const SUBSCRIPTION_TOAST_MS = 2500;
const SUCCESS_TOAST = {
  variant: 'prominent',
  duration: SUBSCRIPTION_TOAST_MS,
} as const;

function isNoAccess(err: unknown): boolean {
  // These endpoints need the acc_int.user role (not admin) — a missing role
  // may come back as 401 or 403.
  return err instanceof ApiError && (err.status === 401 || err.status === 403);
}

/** Message for a failed subscription-list load. */
export function loadErrorMessage(err: unknown, fallback: string): string {
  if (isNoAccess(err)) return `${NO_ACCESS_TITLE}.`;
  return err instanceof Error && err.message ? err.message : fallback;
}

interface Options<T> {
  items: T[];
  setItems: Dispatch<SetStateAction<T[]>>;
  getKey: (item: T) => string;
  getEnabled: (item: T) => boolean;
  withEnabled: (item: T, enabled: boolean) => T;
  /** Persists the change; resolves to the value the server now holds. */
  commit: (item: T, next: boolean) => Promise<boolean>;
  labelOf: (item: T) => string;
  /** Called after a 404 — the item no longer exists server-side. */
  onNotFound: () => void;
}

/**
 * Optimistic on/off toggling with per-item rollback. API-agnostic: the
 * caller owns the items and supplies `commit`. A key that is already saving
 * ignores further clicks, so a rollback can never clobber a newer change.
 */
export function useOptimisticToggle<T>(options: Options<T>) {
  const optionsRef = useRef(options);
  optionsRef.current = options;

  const [pending, setPending] = useState<ReadonlySet<string>>(new Set());
  const pendingRef = useRef(new Set<string>());
  const mountedRef = useRef(false);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const setEnabledFor = useCallback((key: string, enabled: boolean) => {
    const { setItems, getKey, withEnabled } = optionsRef.current;
    setItems((prev) =>
      prev.map((item) =>
        getKey(item) === key ? withEnabled(item, enabled) : item
      )
    );
  }, []);

  const markPending = useCallback((key: string, on: boolean) => {
    if (on) pendingRef.current.add(key);
    else pendingRef.current.delete(key);
    if (mountedRef.current) setPending(new Set(pendingRef.current));
  }, []);

  const toggle = useCallback(
    async (key: string, next: boolean): Promise<void> => {
      const { items, getKey, getEnabled, commit, labelOf, onNotFound } =
        optionsRef.current;
      if (pendingRef.current.has(key)) return;
      const item = items.find((i) => getKey(i) === key);
      if (!item) return;
      const previous = getEnabled(item);
      if (previous === next) return;
      const label = labelOf(item);

      setEnabledFor(key, next);
      markPending(key, true);
      try {
        const saved = await commit(item, next);
        if (mountedRef.current) setEnabledFor(key, saved);
        if (saved) {
          toast.success(`Subscribed to ${label}`, {
            description: `You'll get email updates for ${label}.`,
            icon: BellRing,
            ...SUCCESS_TOAST,
          });
        } else {
          toast.info(`Unsubscribed from ${label}`, {
            description: `You won't get email updates for ${label}.`,
            icon: BellOff,
            ...SUCCESS_TOAST,
          });
        }
      } catch (err) {
        if (mountedRef.current) setEnabledFor(key, previous);
        const retry = { label: 'Retry', onClick: () => void toggle(key, next) };
        if (isNoAccess(err)) {
          toast.error(NO_ACCESS_TITLE, {
            description: 'Ask your administrator for access.',
            variant: 'prominent',
          });
        } else if (err instanceof ApiError && err.status === 404) {
          toast.error(`${label} is no longer available`, {
            description: 'The list has been refreshed.',
            variant: 'prominent',
          });
          if (mountedRef.current) onNotFound();
        } else if (err instanceof ApiError && err.status === 0) {
          toast.error("Couldn't reach the server", {
            description: `Your subscription to ${label} wasn't changed.`,
            action: retry,
            variant: 'prominent',
          });
        } else {
          toast.error("Couldn't update subscription", {
            description: err instanceof Error ? err.message : undefined,
            action: retry,
            variant: 'prominent',
          });
        }
      } finally {
        markPending(key, false);
      }
    },
    [markPending, setEnabledFor]
  );

  return { pending, toggle };
}
