import { useAccount } from '~/prototype/msal';
import { User } from 'lucide-react';
import { useEffect, useState } from 'react';

import { getAvatarColorClass, getInitials } from '~/utils/avatar';
import { getProfilePhotoUrl } from '~/utils/graphPhoto';

interface UserAvatarProps {
  /** Overrides the MSAL display name; defaults to the active account's. */
  name?: string | null;
  size?: 'sm' | 'md';
  className?: string;
}

const SIZE_CLASSES = {
  md: 'h-8 w-8 text-xs',
  sm: 'h-6 w-6 text-[10px]',
} as const;

/**
 * The signed-in user's picture: their Azure AD photo when one resolves,
 * otherwise their initials on a name-derived color, otherwise (no name at
 * all — e.g. local dev with SSO off) the plain user icon.
 */
export function UserAvatar({
  name,
  size = 'md',
  className = '',
}: UserAvatarProps) {
  const account = useAccount();
  const displayName = name ?? account?.name ?? null;
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [photoFailed, setPhotoFailed] = useState(false);

  useEffect(() => {
    if (!account) {
      setPhotoUrl(null);
      return;
    }
    let cancelled = false;
    getProfilePhotoUrl(account).then((url) => {
      if (cancelled) return;
      setPhotoUrl(url);
      setPhotoFailed(false);
    });
    return () => {
      cancelled = true;
    };
  }, [account]);

  const sizeClass = SIZE_CLASSES[size];

  if (photoUrl && !photoFailed) {
    return (
      <img
        src={photoUrl}
        alt={displayName ? `Profile photo of ${displayName}` : 'Profile photo'}
        onError={() => setPhotoFailed(true)}
        className={`${sizeClass} shrink-0 rounded-full object-cover ${className}`}
      />
    );
  }

  const initials = getInitials(displayName);
  if (initials) {
    return (
      <div
        role="img"
        aria-label={displayName ?? undefined}
        className={`${sizeClass} ${getAvatarColorClass(displayName)} flex shrink-0 items-center justify-center rounded-full font-medium text-white ${className}`}
      >
        {initials}
      </div>
    );
  }

  return (
    <div
      role="img"
      aria-label="Current user"
      className={`${sizeClass} flex shrink-0 items-center justify-center rounded-full bg-gray-200 ${className}`}
    >
      <User size={size === 'sm' ? 12 : 16} className="text-gray-600" />
    </div>
  );
}
