import { useEffect, useState } from 'react';

import { ApiError } from '~/api/client';

/**
 * Renders the list row immediately, then refreshes it from the detail
 * endpoint. A 404 shows `notFoundText`; other errors keep the row content
 * and explain the refresh failure.
 */
export function useDetail<T extends { id: number }>(
  initial: T,
  get: (id: number) => Promise<T>,
  { notFoundText, noun }: { notFoundText: string; noun: string }
) {
  const [item, setItem] = useState<T>(initial);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setItem(initial);
    setError(null);
    get(initial.id)
      .then((detail) => {
        if (!cancelled) setItem(detail);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setError(
          err instanceof ApiError && err.status === 404
            ? notFoundText
            : `Couldn't refresh this ${noun}. ${
                err instanceof Error ? err.message : ''
              }`.trim()
        );
      });
    return () => {
      cancelled = true;
    };
  }, [initial, get, notFoundText, noun]);

  return { item, error };
}
