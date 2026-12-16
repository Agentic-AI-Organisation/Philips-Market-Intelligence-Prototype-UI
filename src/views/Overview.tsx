import { useEffect, useState } from 'react';

import { api, type ResearchGroup } from '~/api/client';
import { useClientContext } from '~/context/ClientContext';

// Page disabled for now — flip this to true to bring it back.
const OVERVIEW_ENABLED: boolean = false;

export function Overview() {
  const { selectedAccountId, selectedAccountName } = useClientContext();
  const [groups, setGroups] = useState<ResearchGroup[] | undefined>(undefined);

  useEffect(() => {
    if (!OVERVIEW_ENABLED) return;
    api
      .groups()
      .then(setGroups)
      .catch(() => setGroups([]));
  }, []);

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
