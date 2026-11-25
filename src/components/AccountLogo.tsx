import { Building2 } from 'lucide-react';
import { useEffect, useState } from 'react';

import { api } from '~/api/client';
import { failedLogos, logoUrlCache, pendingFetches } from '~/utils/logoCache';

function initial(name: string): string {
  return name.trim().charAt(0).toUpperCase() || '?';
}

export interface AccountLogoProps {
  accountId: string;
  name: string;
  hasLogo?: boolean;
  size?: number;
  className?: string;
  fallbackType?: 'building' | 'initial';
  roundedClassName?: string;
}

export function AccountLogo({
  accountId,
  name,
  hasLogo = false,
  size = 24,
  className = '',
  fallbackType = 'building',
  roundedClassName,
}: AccountLogoProps) {
  const [logoUrl, setLogoUrl] = useState<string | null>(() =>
    hasLogo ? (logoUrlCache.get(accountId) ?? null) : null
  );
  const [imgError, setImgError] = useState<boolean>(() =>
    failedLogos.has(accountId)
  );

  useEffect(() => {
    // If backend reports no logo, do not make any network calls.
    if (!hasLogo) {
      setLogoUrl(null);
      setImgError(false);
      return;
    }

    if (failedLogos.has(accountId)) {
      setImgError(true);
      return;
    }

    const cached = logoUrlCache.get(accountId);
    if (cached) {
      setLogoUrl(cached);
      setImgError(false);
      return;
    }

    let cancelled = false;

    const fetchPromise =
      pendingFetches.get(accountId) ??
      api
        .accountLogo(accountId)
        .then((blob) => {
          const url = URL.createObjectURL(blob);
          logoUrlCache.set(accountId, url);
          return url;
        })
        .catch(() => {
          failedLogos.add(accountId);
          return null;
        })
        .finally(() => {
          pendingFetches.delete(accountId);
        });

    if (!pendingFetches.has(accountId)) {
      pendingFetches.set(accountId, fetchPromise);
    }

    fetchPromise.then((url) => {
      if (cancelled) return;
      if (url) {
        setLogoUrl(url);
        setImgError(false);
      } else {
        setImgError(true);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [accountId, hasLogo]);

  const rounded = roundedClassName ?? 'rounded-full';
  const iconSize = Math.max(12, Math.round(size * 0.55));
  const imgPadding = size > 32 ? 'p-1.5' : 'p-0.5';

  if (!hasLogo || imgError || !logoUrl) {
    if (fallbackType === 'initial') {
      return (
        <div
          className={`inline-flex items-center justify-center bg-brand-600 text-white font-semibold shrink-0 ${rounded} ${className}`}
          style={{
            width: size,
            height: size,
            fontSize: Math.max(12, Math.round(size * 0.4)),
          }}
          aria-hidden="true"
          title={name}
        >
          {initial(name)}
        </div>
      );
    }
    return (
      <div
        className={`inline-flex items-center justify-center border border-gray-200 bg-gray-50 text-gray-400 shrink-0 ${rounded} ${className}`}
        style={{ width: size, height: size }}
        aria-hidden="true"
        title={name}
      >
        <Building2 size={iconSize} aria-hidden="true" />
      </div>
    );
  }

  return (
    <div
      style={{ width: size, height: size }}
      className={`inline-flex items-center justify-center shrink-0 border border-gray-200 bg-white overflow-hidden ${rounded} ${className}`}
    >
      <img
        src={logoUrl}
        alt=""
        aria-hidden="true"
        className={`w-full h-full object-contain ${imgPadding}`}
        onError={() => {
          failedLogos.add(accountId);
          setImgError(true);
        }}
      />
    </div>
  );
}
