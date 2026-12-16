import { AlertTriangle, ArrowLeft, SearchX } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from '~/prototype/router';

/** "Back to Accounts" link above the Account page. */
export function BackToAccounts() {
  return (
    <Link
      to="/accounts"
      className="flex w-fit items-center gap-1.5 self-start rounded-md text-sm font-medium text-gray-600 outline-hidden hover:text-gray-900 focus-visible:ring-2 focus-visible:ring-brand-500"
    >
      <ArrowLeft size={16} aria-hidden="true" />
      Back to Accounts
    </Link>
  );
}

function Panel({
  icon,
  title,
  children,
  role,
}: {
  icon: ReactNode;
  title: string;
  children: ReactNode;
  role?: 'alert';
}) {
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-4">
      <BackToAccounts />
      <section
        role={role}
        aria-labelledby="account-unavailable-title"
        className="flex flex-col items-center gap-3 rounded-2xl border border-gray-200 bg-white px-6 py-14 text-center"
      >
        <span className="flex h-12 w-12 items-center justify-center rounded-full bg-brand-50 text-brand-600">
          {icon}
        </span>
        <h1
          id="account-unavailable-title"
          className="text-base font-semibold text-gray-900"
        >
          {title}
        </h1>
        {children}
      </section>
    </div>
  );
}

/**
 * The account doesn't exist or is outside the user's territory. The
 * backend answers both with the same 404, and so does this message.
 */
export function AccountNotFound() {
  return (
    <Panel
      icon={<SearchX size={22} aria-hidden="true" />}
      title="Account not found"
    >
      <p className="max-w-md text-sm text-gray-500">
        This account doesn&apos;t exist or isn&apos;t available to you. Check
        the link, or choose an account from your list.
      </p>
      <Link
        to="/accounts"
        className="mt-2 rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white outline-hidden hover:bg-brand-700 focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2"
      >
        Go to Accounts
      </Link>
    </Panel>
  );
}

/** Checking the account failed for another reason (network, server). */
export function AccountLoadError({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => void;
}) {
  return (
    <Panel
      role="alert"
      icon={<AlertTriangle size={22} aria-hidden="true" />}
      title="Couldn't load this account"
    >
      <p className="max-w-md text-sm text-gray-500">{message}</p>
      <button
        type="button"
        onClick={onRetry}
        className="mt-2 rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white outline-hidden hover:bg-brand-700 focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2"
      >
        Try again
      </button>
    </Panel>
  );
}
