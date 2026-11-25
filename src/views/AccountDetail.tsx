import { ArrowLeft } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useParams } from '~/prototype/router';

import { api } from '~/api/client';
import { useClientContext } from '~/context/ClientContext';
import { ResearchInsights } from '~/views/ResearchInsights';

export function AccountDetail() {
  const { accountId } = useParams();
  const { clients, loading, setSelectedAccountId } = useClientContext();
  // Null = unresolved. The lookup cache may still be filling (or stale),
  // so an id missing from it is verified via GET /accounts/{id} instead
  // of immediately rendering "Account not found".
  const [exists, setExists] = useState<boolean | null>(null);

  useEffect(() => {
    if (accountId) setSelectedAccountId(accountId);
  }, [accountId, setSelectedAccountId]);

  useEffect(() => {
    if (!accountId) {
      setExists(false);
      return;
    }
    if (Array.isArray(clients) && clients.some((c) => c.account_id === accountId)) {
      setExists(true);
      return;
    }
    if (loading) return;
    let cancelled = false;
    api
      .clientDetail(accountId)
      .then(() => {
        if (!cancelled) setExists(true);
      })
      .catch(() => {
        if (!cancelled) setExists(false);
      });
    return () => {
      cancelled = true;
    };
  }, [accountId, clients, loading]);

  if (loading || exists === null) {
    return <p className="text-sm text-gray-500">Loading account…</p>;
  }

  if (!exists) {
    return (
      <div className="mx-auto flex w-full max-w-6xl flex-col items-start gap-3">
        <BackToAccounts />
        <p className="text-sm text-gray-500">Account not found.</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <BackToAccounts />
      <ResearchInsights />
    </div>
  );
}

function BackToAccounts() {
  return (
    <Link
      to="/"
      className="flex items-center gap-1.5 text-sm font-medium text-gray-600 outline-hidden hover:text-gray-900 focus-visible:ring-2 focus-visible:ring-brand-500"
    >
      <ArrowLeft size={16} aria-hidden="true" />
      Back to Accounts
    </Link>
  );
}
