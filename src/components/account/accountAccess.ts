import { createContext, useCallback, useContext } from 'react';

import { isAccountNotFound } from '~/api/client';

/**
 * Set by the Account page (pages/AccountDetail.tsx): call it when an
 * account-scoped request says the account isn't available (see
 * isAccountNotFound), e.g. it left the user's territory while the page was
 * open. The page then shows "Account not found" in place of the tabs.
 */
export const AccountAccessContext = createContext<(() => void) | null>(null);

/**
 * `(error) => boolean`: reports the account as unavailable and returns true
 * when `error` is an AccountNotFound 404; otherwise returns false, so the
 * caller shows its own error. Outside the Account page it only checks.
 */
export function useAccountNotFoundReporter() {
  const report = useContext(AccountAccessContext);
  return useCallback(
    (error: unknown) => {
      if (!isAccountNotFound(error)) return false;
      report?.();
      return true;
    },
    [report]
  );
}
