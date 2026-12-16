import { X } from 'lucide-react';
import { useEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

import { AccountLogo } from '~/components/AccountLogo';

interface HomeDialogProps {
  /** null = no account logo/name (already shown by the page). */
  account: {
    account_id: string;
    hospital_name: string;
    has_logo: boolean;
  } | null;
  subtitle: ReactNode;
  title: ReactNode;
  titleId: string;
  closeLabel: string;
  footer: ReactNode;
  children: ReactNode;
  onClose: () => void;
  /** Extra header buttons, placed before the close button. */
  headerActions?: ReactNode;
  /** Panel max-width class; wider content (tables) can pass e.g. max-w-3xl. */
  widthClass?: string;
  /** Shown at the right of the title, on the same line (e.g. a total). */
  titleAside?: ReactNode;
}

/**
 * Shared modal shell for Home detail views (insight, meeting): account
 * header, scrollable body, footer. Closes on backdrop, X and Escape.
 */
export function HomeDialog({
  account,
  subtitle,
  title,
  titleId,
  closeLabel,
  footer,
  children,
  onClose,
  headerActions,
  widthClass = 'max-w-md',
  titleAside,
}: HomeDialogProps) {
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      // Above the Topbar (z-100) so the backdrop dims it too — same layer
      // as the admin Sheet.
      className="fixed inset-0 z-[600] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
    >
      <div
        className="absolute inset-0 bg-black/30"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        className={`relative flex max-h-[calc(100vh-2rem)] w-full ${widthClass} flex-col rounded-2xl border border-gray-200 bg-white shadow-2xl`}
      >
        <div className="flex items-start justify-between gap-3 border-b border-gray-100 px-5 py-4">
          <div className="flex min-w-0 items-center gap-3">
            {account && (
              <AccountLogo
                accountId={account.account_id}
                name={account.hospital_name}
                hasLogo={account.has_logo}
                size={32}
                roundedClassName="rounded-md"
              />
            )}
            <div className="min-w-0">
              {account && (
                <p className="truncate text-sm font-semibold text-gray-900">
                  {account.hospital_name}
                </p>
              )}
              <p className="truncate text-xs text-gray-500">{subtitle}</p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {headerActions}
            <button
              ref={closeRef}
              type="button"
              onClick={onClose}
              aria-label={closeLabel}
              className="rounded-lg p-1.5 text-gray-400 outline-hidden hover:bg-gray-100 hover:text-gray-600 focus-visible:ring-2 focus-visible:ring-brand-500"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        <div className="flex flex-col gap-3 overflow-y-auto px-5 py-4">
          {titleAside ? (
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <h2
                id={titleId}
                className="min-w-0 text-base font-semibold text-gray-900"
              >
                {title}
              </h2>
              {titleAside}
            </div>
          ) : (
            <h2 id={titleId} className="text-base font-semibold text-gray-900">
              {title}
            </h2>
          )}
          {children}
        </div>

        <div className="border-t border-gray-100 px-5 py-3 text-xs text-gray-500">
          {footer}
        </div>
      </div>
    </div>,
    document.body
  );
}

/** Inline error inside a dialog body. */
export function DialogError({ message }: { message: string }) {
  return (
    <p
      role="alert"
      className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
    >
      {message}
    </p>
  );
}
