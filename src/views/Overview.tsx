import {
  api,
  RESEARCH_GROUPS_QUERY_KEY,
  type ResearchGroup,
} from '~/api/client';
import { useClientContext } from '~/context/ClientContext';
import { useCachedQuery } from '~/utils/useCachedQuery';

// Page disabled for now — flip this to true to bring it back.
const OVERVIEW_ENABLED: boolean = false;

export function Overview() {
  const { selectedAccountId, selectedAccountName } = useClientContext();
  // Same cached research groups as the Account page.
  const { data, error } = useCachedQuery<ResearchGroup[]>({
    queryKey: RESEARCH_GROUPS_QUERY_KEY,
    queryFn: () => api.groups(),
    enabled: OVERVIEW_ENABLED,
  });
  const groups = data ?? (error ? [] : undefined);

  if (!OVERVIEW_ENABLED) return null;

  if (!selectedAccountId) {
    return (
      <p className="text-sm text-gray-500">
        Select a client to view its research overview.
      </p>
    );
  }

  if (groups === undefined) {
    return <p className="text-sm text-gray-500">Loading requirement groups…</p>;
  }

  return (
    <div className="space-y-6">
      <h1 className="text-xl font-semibold text-gray-900">
        {selectedAccountName}
      </h1>
      <p className="text-sm text-gray-500">
        Research coverage across all requirement groups
      </p>
    </div>
  );
}
