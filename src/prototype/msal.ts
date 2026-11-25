'use client';

/**
 * Prototype-only stand-in for @azure/msal-react's useAccount(): always the
 * same signed-in user, no Azure AD involved.
 */

import { PROTOTYPE_USER } from './roles';

export interface AccountInfo {
  name?: string;
  username: string;
  idTokenClaims?: Record<string, unknown>;
}

const ACCOUNT: AccountInfo = {
  name: PROTOTYPE_USER.name,
  username: PROTOTYPE_USER.username,
};

export function useAccount(): AccountInfo | null {
  return ACCOUNT;
}
