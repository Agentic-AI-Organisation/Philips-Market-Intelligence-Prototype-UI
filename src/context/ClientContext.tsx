import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { api, type ClientSummary } from "~/api/client";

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

const ClientContext = createContext<ClientContextValue | undefined>(undefined);

export function ClientProvider({ children }: { children: ReactNode }) {
  const [clients, setClients] = useState<ClientSummary[]>([]);
  const [selectedAccountId, setSelectedAccountId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<Date | null>(null);

  const fetchClients = useCallback(async () => {
    setLoading(true);
    try {
      // fetchAllClients always resolves to an array (never the raw page
      // envelope), so list consumers below can't hit `find/map of undefined`.
      const list = await api.fetchAllClients();
      setClients(Array.isArray(list) ? list : []);
      setSelectedAccountId((current) => current ?? list[0]?.account_id ?? null);
      setError(null);
      setLastSyncedAt(new Date());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load clients");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchClients();
  }, [fetchClients]);

  const value: ClientContextValue = {
    clients,
    selectedAccountId,
    selectedAccountName: clients.find((c) => c.account_id === selectedAccountId)?.hospital_name ?? null,
    setSelectedAccountId,
    loading,
    error,
    refresh: fetchClients,
    lastSyncedAt,
  };

  return <ClientContext.Provider value={value}>{children}</ClientContext.Provider>;
}

export function useClientContext() {
  const ctx = useContext(ClientContext);
  if (!ctx) throw new Error("useClientContext must be used within a ClientProvider");
  return ctx;
}
