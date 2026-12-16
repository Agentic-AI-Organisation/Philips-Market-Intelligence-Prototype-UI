// Prototype-only stand-in for the real MSAL instance. Nothing here talks to
// Azure AD; it only exists so ported modules that import it keep compiling.
import { PROTOTYPE_USER } from '~/prototype/roles';

export const researchApiRequest = { scopes: ['mock-research-api'] };
export const chatqueryApiRequest = { scopes: ['mock-chatquery-api'] };

export const msalInstance = {
  getActiveAccount: () => ({
    name: PROTOTYPE_USER.name,
    username: PROTOTYPE_USER.username,
  }),
  acquireTokenSilent: async (
    _request?: unknown
  ): Promise<{ accessToken: string }> => {
    throw new Error('No tokens in the prototype');
  },
};
