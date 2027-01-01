import { useCallback, useSyncExternalStore } from 'react';

/**
 * The Accounts page's own UI state (search, sort, filter, page, active view,
 * selected rows, a row refresh still starting), kept outside the component
 * so leaving the page (to Home, an account, Chat…) and coming back shows it
 * exactly as the user left it.
 *
 * In memory only: a full page reload or a new tab starts fresh. Shared by
 * every mounted instance (an external store), so work that finishes while
 * the user is elsewhere — e.g. a row refresh clearing the selection — is
 * what they see on return.
 */
const values = new Map<string, unknown>();
const listeners = new Map<string, Set<() => void>>();

function subscribeTo(key: string, listener: () => void) {
  let set = listeners.get(key);
  if (!set) {
    set = new Set();
    listeners.set(key, set);
  }
  set.add(listener);
  return () => {
    set.delete(listener);
  };
}

export type MemoryUpdate<T> = T | ((prev: T) => T);

/** Writes a value (works even after the page has unmounted). */
export function setAccountsPageMemory<T>(key: string, update: MemoryUpdate<T>) {
  const prev = values.get(key) as T;
  const next =
    typeof update === 'function' ? (update as (p: T) => T)(prev) : update;
  if (Object.is(next, prev)) return;
  values.set(key, next);
  listeners.get(key)?.forEach((l) => l());
}

export function readAccountsPageMemory<T>(key: string): T | undefined {
  return values.get(key) as T | undefined;
}

/** Like useState, but the value survives the page unmounting. `initial` is
 * used only the first time this key is read in the session. */
export function useAccountsPageMemory<T>(
  key: string,
  initial: T
): [T, (update: MemoryUpdate<T>) => void] {
  const value = useSyncExternalStore(
    useCallback((l: () => void) => subscribeTo(key, l), [key]),
    () => {
      if (!values.has(key)) values.set(key, initial);
      return values.get(key) as T;
    }
  );
  const set = useCallback(
    (update: MemoryUpdate<T>) => setAccountsPageMemory(key, update),
    [key]
  );
  return [value, set];
}

/** Forget everything (tests). */
export function resetAccountsPageMemory() {
  values.clear();
}
