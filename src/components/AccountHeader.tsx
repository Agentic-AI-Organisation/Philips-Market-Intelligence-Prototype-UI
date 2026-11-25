import { MapPin } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';

import { api, type ClientDetail } from '~/api/client';
import { AccountLogo } from '~/components/AccountLogo';
import { useClientContext } from '~/context/ClientContext';

function locationLabel(
  location: ClientDetail['location'] | undefined
): string | null {
  if (!location) return null;
  const parts = [location.city, location.region || location.country].filter(
    Boolean
  );
  return parts.length > 0 ? parts.join(', ') : null;
}

export function AccountHeader({
  accountId,
  tabs,
}: {
  accountId: string;
  /** Rendered as the header card's bottom strip (section tabs), separated
   * from the identity row by a light divider so they read as one surface. */
  tabs?: ReactNode;
}) {
  const { clients, selectedAccountName } = useClientContext();
  const [detail, setDetail] = useState<ClientDetail | null>(null);
  // Location is the only thing this component needs beyond what
  // ClientContext already has, so cache it per account — otherwise every
  // account switch re-fetched and blanked it out even on a revisit.
  const cacheRef = useRef<Map<string, ClientDetail>>(new Map());

  useEffect(() => {
    const cached = cacheRef.current.get(accountId);
    if (cached) {
      setDetail(cached);
      return;
    }
    let cancelled = false;
    setDetail(null);
    api
      .clientDetail(accountId)
      .then((d) => {
        if (cancelled) return;
        cacheRef.current.set(accountId, d);
        setDetail(d);
      })
      .catch(() => {
        if (!cancelled) setDetail(null);
      });
    return () => {
      cancelled = true;
    };
  }, [accountId]);

  // Name is already known synchronously from ClientContext (the account
  // picker couldn't have selected it otherwise), so show it immediately
  // instead of waiting on the clientDetail round trip.
  const name = selectedAccountName ?? detail?.hospital_name ?? '';
  const location = locationLabel(detail?.location);
  const accountFromContext = clients.find((c) => c.account_id === accountId);
  const hasLogo = accountFromContext?.has_logo ?? detail?.has_logo;

  return (
    <div className="rounded-xl border border-gray-200 bg-white">
      <div className="flex items-center gap-3 p-4">
        <AccountLogo
          accountId={accountId}
          name={name}
          hasLogo={hasLogo}
          size={44}
          fallbackType="initial"
          roundedClassName="rounded-full"
        />
        <div>
          <h1 className="text-lg font-semibold text-gray-900">{name}</h1>
          {location && (
            <p className="mt-0.5 flex items-center gap-1 text-sm text-gray-500">
              <MapPin size={13} />
              {location}
            </p>
          )}
        </div>
      </div>
      {tabs && <div className="px-4">{tabs}</div>}
    </div>
  );
}
