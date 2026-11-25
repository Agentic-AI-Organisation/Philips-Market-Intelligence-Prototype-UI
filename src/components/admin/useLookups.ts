import { useEffect, useMemo, useState } from 'react';

import { api, type ClientSummary, type ResearchGroup } from '~/api/client';

/**
 * Accounts + research areas for admin filter dropdowns and labels. Lookup
 * failures degrade to empty lists (filters fall back to "All") rather than
 * blocking the tab — the list itself surfaces real errors.
 */
export function useSchedulingLookups() {
  const [accounts, setAccounts] = useState<ClientSummary[]>([]);
  const [areas, setAreas] = useState<ResearchGroup[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      api.fetchAllClients().catch((): ClientSummary[] => []),
      api.groups().catch((): ResearchGroup[] => []),
    ]).then(([clientList, groupList]) => {
      if (cancelled) return;
      setAccounts(Array.isArray(clientList) ? clientList : []);
      setAreas(groupList);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const accountsById = useMemo(
    () => new Map(accounts.map((a) => [a.account_id, a])),
    [accounts]
  );
  const areasById = useMemo(
    () => new Map(areas.map((g) => [g.research_group_id, g])),
    [areas]
  );

  return { accounts, areas, accountsById, areasById, loading };
}
