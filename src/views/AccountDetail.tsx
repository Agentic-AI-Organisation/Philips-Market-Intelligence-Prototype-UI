import { useCallback, useEffect, useState } from 'react';
import { useParams } from '~/prototype/router';

import { api, ApiError } from '~/api/client';
import { CenteredLoading } from '~/components/CenteredLoading';
import {
  AccountLoadError,
  AccountNotFound,
  BackToAccounts,
} from '~/components/account/AccountUnavailable';
import { AccountAccessContext } from '~/components/account/accountAccess';
import { useClientContext } from '~/context/ClientContext';
import { ResearchInsights } from '~/views/ResearchInsights';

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
  const [access, setAccess] = useState<Access>({ status: 'checking' });
  const [retryKey, setRetryKey] = useState(0);

  useEffect(() => {
    if (!accountId) {
      setAccess({ status: 'not-found' });
      return;
    }
    if (clients.some((c) => c.account_id === accountId)) {
      setAccess({ status: 'ok' });
      return;
    }
    setAccess({ status: 'checking' });
    if (loading) return;
    let cancelled = false;
    api
      .clientDetail(accountId)
      .then(() => {
        if (!cancelled) setAccess({ status: 'ok' });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setAccess(
          err instanceof ApiError && err.status === 404
            ? { status: 'not-found' }
            : {
                status: 'error',
                message:
                  err instanceof Error && err.message
                    ? err.message
                    : 'Something went wrong. Try again.',
              }
        );
      });
    return () => {
      cancelled = true;
    };
  }, [accountId, clients, loading, retryKey]);

  // Only an account the user can open becomes the app-wide selection (the
  // AI Assistant and Chat Assistant default to it), never one that 404'd.
  useEffect(() => {
    if (accountId && access.status === 'ok') setSelectedAccountId(accountId);
  }, [accountId, access.status, setSelectedAccountId]);

  // A tab got AccountNotFound (e.g. the account left the user's territory
  // while the page was open): the whole page says so.
  const reportNotFound = useCallback(
    () => setAccess({ status: 'not-found' }),
    []
  );

  if (access.status === 'not-found') return <AccountNotFound />;
  if (access.status === 'error') {
    return (
      <AccountLoadError
        message={access.message}
        onRetry={() => setRetryKey((k) => k + 1)}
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
