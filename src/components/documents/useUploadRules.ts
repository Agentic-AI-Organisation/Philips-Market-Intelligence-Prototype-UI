import { useQuery } from '@tanstack/react-query';

import {
  DEFAULT_UPLOAD_RULES,
  documentsApi,
  type UploadRules,
} from '~/api/documents';
import { queryClient } from '~/queryClient';

const UPLOAD_RULES_QUERY_KEY = ['uploadRules'] as const;

// Rules only change with a backend deploy: loaded once per session.
const uploadRulesQuery = {
  queryKey: UPLOAD_RULES_QUERY_KEY,
  queryFn: async (): Promise<UploadRules> => ({
    ...DEFAULT_UPLOAD_RULES,
    ...(await documentsApi.getUploadRules()),
  }),
  staleTime: Infinity,
  retry: false,
};

/**
 * GET /documents/upload-rules, loaded once when the upload panel first opens
 * and shared afterwards. If it can't be loaded (e.g. a research-api without
 * the endpoint), the documented defaults are used and the next open tries
 * again (a failure is never cached as the rules). The server checks every
 * upload either way.
 */
export function loadUploadRules(): Promise<UploadRules> {
  return queryClient
    .fetchQuery(uploadRulesQuery)
    .catch(() => DEFAULT_UPLOAD_RULES);
}

/** Forgets the loaded rules (tests). */
export function resetUploadRules() {
  queryClient.removeQueries({ queryKey: UPLOAD_RULES_QUERY_KEY });
}

/** The upload rules; null while they load (defaults if they can't be). */
export function useUploadRules(): UploadRules | null {
  const query = useQuery(uploadRulesQuery, queryClient);
  if (query.data) return query.data;
  return query.isError ? DEFAULT_UPLOAD_RULES : null;
}
