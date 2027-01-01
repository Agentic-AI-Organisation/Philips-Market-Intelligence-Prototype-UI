import { useQuery } from '@tanstack/react-query';

import { ApiError } from '~/api/client';
import { useAppQueryClient } from '~/utils/useCachedQuery';

/**
 * Renders the list row immediately, then refreshes it from the detail
 * endpoint. A 404 shows `notFoundText`; other errors keep the row content
 * and explain the refresh failure. The detail is cached per `noun` + id, so
 * reopening the same item shows the fresh copy at once.
 */
export function useDetail<T extends { id: number }>(
  initial: T,
  get: (id: number) => Promise<T>,
  { notFoundText, noun }: { notFoundText: string; noun: string }
) {
  const client = useAppQueryClient();
  const query = useQuery(
    {
      queryKey: ['detail', noun, initial.id],
      queryFn: () => get(initial.id),
    },
    client
  );

  const error = query.error
    ? query.error instanceof ApiError && query.error.status === 404
      ? notFoundText
      : `Couldn't refresh this ${noun}. ${
          query.error instanceof Error ? query.error.message : ''
        }`.trim()
    : null;

  return { item: query.data ?? initial, error };
}
