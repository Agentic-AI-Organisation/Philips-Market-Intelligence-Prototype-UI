import { useQuery } from '@tanstack/react-query';
import { useCallback, useEffect, useState } from 'react';
import { useParams } from '~/prototype/router';

import { api, ApiError, clientDetailQueryKey } from '~/api/client';
import { CenteredLoading } from '~/components/CenteredLoading';
import {
  AccountLoadError,
  AccountNotFound,
  BackToAccounts,
} from '~/components/account/AccountUnavailable';
import { AccountAccessContext } from '~/components/account/accountAccess';
import { useClientContext } from '~/context/ClientContext';
import { ResearchInsights } from '~/views/ResearchInsights';
import { useAppQueryClient } from '~/utils/useCachedQuery';

type Access =
  | { status: 'checking' }
  | { status: 'ok' }
  | { status: 'not-found' }
  | { status: 'error'; message: string };

/**
 * Account page. The backend only lists accounts in the user's territory
 * (admins: all), so an id from the list is shown straight away. Any other
 * id (a typed or shared URL) is checked with GET /accounts/{id}: a 404,
 * whether the account doesn't exist or is outside the territory, shows
 * "Account not found"; other failures show an error with Try again.
 */
export function AccountDetail() {
  const { accountId } = useParams();
  const { clients, loading, selectedAccountId, setSelectedAccountId } =
    useClientContext();
  const client = useAppQueryClient();
  const inList = !!accountId && clients.some((c) => c.account_id === accountId);
  // Only an id that isn't in the user's list needs checking; cached per
  // account (the same entry the header reads), so a revisit is instant.
  const detailQuery = useQuery(
    {
      queryKey: clientDetailQueryKey(accountId ?? ''),
      queryFn: () => api.clientDetail(accountId as string),
      enabled: !!accountId && !inList && !loading,
    },
    client
  );
  // A tab got AccountNotFound (e.g. the account left the user's territory
  // while the page was open): the whole page says so — for this account.
  const [notFoundId, setNotFoundId] = useState<string | null>(null);

  let access: Access;
  if (!accountId || notFoundId === accountId) access = { status: 'not-found' };
  else if (inList) access = { status: 'ok' };
  else if (loading) access = { status: 'checking' };
  else if (detailQuery.data) access = { status: 'ok' };
  else if (detailQuery.error) {
    const err = detailQuery.error;
    access =
      err instanceof ApiError && err.status === 404
        ? { status: 'not-found' }
        : {
            status: 'error',
            message:
              err instanceof Error && err.message
                ? err.message
                : 'Something went wrong. Try again.',
          };
  } else access = { status: 'checking' };

  // Only an account the user can open becomes the app-wide selection (the
  // AI Assistant and Chat Assistant default to it), never one that 404'd.
  useEffect(() => {
    if (accountId && access.status === 'ok') setSelectedAccountId(accountId);
  }, [accountId, access.status, setSelectedAccountId]);

  const reportNotFound = useCallback(
    () => setNotFoundId(accountId ?? null),
    [accountId]
  );

  if (access.status === 'not-found') return <AccountNotFound />;
  if (access.status === 'error') {
    return (
      <AccountLoadError
        message={access.message}
        onRetry={() => void detailQuery.refetch()}
      />
    );
  }
  // The page loads its tabs for the selected account: wait until that is
  // this account, so the previous account's data never flashes.
  if (access.status === 'checking' || selectedAccountId !== accountId) {
    return <CenteredLoading label="Loading account…" />;
  }

  return (
    <AccountAccessContext.Provider value={reportNotFound}>
      <div className="flex flex-col gap-5">
        <BackToAccounts />
        <ResearchInsights />
      </div>
    </AccountAccessContext.Provider>
  );
}
