import { SCHEDULING_ADMIN_ROLE } from '~/utils/adminRole';
import { appConfigs } from '~/utils/appConfig';
import { decodeJwtRoles } from '~/utils/jwt';
import { msalInstance, researchApiRequest } from '~/utils/msalConfig';

import { createMockDocumentsApi } from './documentsMockStore';

/**
 * Local-dev documents backend (`USE_MOCK_DOCUMENTS` in the local config),
 * seeded with the UI prototype's sample documents. Uses the signed-in user and
 * the same acc_int.admin check as the UI, so permissions behave as they will
 * against research-api. With SSO off, you're "Local User" and an admin.
 */
export const mockDocumentsApi = createMockDocumentsApi({
  currentUser: () => {
    const account = appConfigs.ENABLE_SSO
      ? msalInstance.getActiveAccount()
      : null;
    return account
      ? { user_id: account.username, name: account.name ?? null }
      : { user_id: 'local.user@philips.com', name: 'User, Local' };
  },
  isAdmin: async () => {
    if (!appConfigs.ENABLE_SSO) return true;
    const account = msalInstance.getActiveAccount();
    if (!account) return false;
    try {
      const { accessToken } = await msalInstance.acquireTokenSilent({
        ...researchApiRequest,
        account,
      });
      return decodeJwtRoles(accessToken).includes(SCHEDULING_ADMIN_ROLE);
    } catch {
      return false;
    }
  },
});
