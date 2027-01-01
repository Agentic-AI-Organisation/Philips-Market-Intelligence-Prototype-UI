import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';

import {
  ALL_CLIENTS_QUERY_KEY,
  api,
  fetchAllClientsList,
  RESEARCH_GROUPS_QUERY_KEY,
  type ClientSummary,
  type ResearchGroup,
} from '~/api/client';
import { useAppQueryClient } from '~/utils/useCachedQuery';

const NO_ACCOUNTS: ClientSummary[] = [];
const NO_AREAS: ResearchGroup[] = [];

/**
 * Accounts + research areas for admin filter dropdowns and labels. Lookup
 * failures degrade to empty lists (filters fall back to "All") rather than
 * blocking the tab — the list itself surfaces real errors. Both come from
 * the shared cache (the same accounts list as ClientContext, the same
 * research groups as the Account page), so they're usually loaded already.
 */
export function useSchedulingLookups() {
  const client = useAppQueryClient();
  const clientsQuery = useQuery(
    { queryKey: ALL_CLIENTS_QUERY_KEY, queryFn: fetchAllClientsList },
    client
  );
  const groupsQuery = useQuery(
    { queryKey: RESEARCH_GROUPS_QUERY_KEY, queryFn: () => api.groups() },
    client
  );
  const accounts = clientsQuery.data ?? NO_ACCOUNTS;
  const areas = groupsQuery.data ?? NO_AREAS;

  const accountsById = useMemo(
    () => new Map(accounts.map((a) => [a.account_id, a])),
    [accounts]
  );
  const areasById = useMemo(
    () => new Map(areas.map((g) => [g.research_group_id, g])),
    [areas]
  );

  return {
    accounts,
    areas,
    accountsById,
    areasById,
    loading: clientsQuery.isPending || groupsQuery.isPending,
  };
}
