import { useQuery } from '@tanstack/react-query';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';

import {
  ALL_CLIENTS_QUERY_KEY,
  fetchAllClientsList,
  type ClientSummary,
} from '~/api/client';
import { useAppQueryClient } from '~/utils/useCachedQuery';

interface ClientContextValue {
  clients: ClientSummary[];
  selectedAccountId: string | null;
  selectedAccountName: string | null;
  setSelectedAccountId: (accountId: string) => void;
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  lastSyncedAt: Date | null;
}

const NO_CLIENTS: ClientSummary[] = [];

const ClientContext = createContext<ClientContextValue | undefined>(undefined);

export function ClientProvider({ children }: { children: ReactNode }) {
  const client = useAppQueryClient();
  const query = useQuery(
    { queryKey: ALL_CLIENTS_QUERY_KEY, queryFn: fetchAllClientsList },
    client
  );
  const clients = query.data ?? NO_CLIENTS;
  const [selectedAccountId, setSelectedAccountId] = useState<string | null>(
    null
  );

  // First load: default the selection to the first account.
  useEffect(() => {
    if (query.data) {
      setSelectedAccountId(
        (current) => current ?? query.data[0]?.account_id ?? null
      );
    }
  }, [query.data]);

  const { refetch } = query;
  const refresh = useCallback(async () => {
    await refetch();
  }, [refetch]);

  const value: ClientContextValue = {
    clients,
    selectedAccountId,
    selectedAccountName:
      clients.find((c) => c.account_id === selectedAccountId)?.hospital_name ??
      null,
    setSelectedAccountId,
    loading: query.isPending,
    error: query.error
      ? query.error instanceof Error
        ? query.error.message
        : 'Failed to load clients'
      : null,
    refresh,
    lastSyncedAt: query.dataUpdatedAt ? new Date(query.dataUpdatedAt) : null,
  };

  return (
    <ClientContext.Provider value={value}>{children}</ClientContext.Provider>
  );
}

export function useClientContext() {
  const ctx = useContext(ClientContext);
  if (!ctx)
    throw new Error('useClientContext must be used within a ClientProvider');
  return ctx;
}
