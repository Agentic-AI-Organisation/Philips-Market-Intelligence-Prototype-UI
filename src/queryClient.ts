import { QueryClient } from '@tanstack/react-query';

// One shared QueryClient for the whole app, created once at module scope
// (not inside a component) so its cache survives across route changes and
// view switches — revisiting a page already opened this session is instant
// instead of re-fetching from scratch on every mount.
//
// staleTime is generous by default: most of what this app caches only
// changes when the signed-in user themselves changes it, and every save
// patches the cache directly (setQueryData) or invalidates it — so a long
// staleTime doesn't risk showing stale data after an action the user just
// took, only after a change made elsewhere (another tab or user).
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 5 * 60 * 1000,
      refetchOnWindowFocus: false,
      retry: (failureCount, error) => failureCount < 1 && !isClientError(error),
    },
  },
});

/** HTTP status of an API error, whichever client threw it. */
function errorStatus(error: unknown): number | null {
  if (typeof error !== 'object' || error === null) return null;
  const e = error as { status?: unknown; response?: { status?: unknown } };
  if (typeof e.status === 'number') return e.status;
  if (typeof e.response?.status === 'number') return e.response.status;
  return null;
}

/**
 * 4xx (not found, no access, bad request) won't change on a retry, so the
 * error shows at once instead of after a pointless second request.
 */
function isClientError(error: unknown): boolean {
  const status = errorStatus(error);
  return status !== null && status >= 400 && status < 500;
}
