import {
  isAccountTabsMockEnabled,
  mockContactsApi,
  mockOpportunitiesApi,
} from '~/mocks/accountTabsMock';

import { contactsApi, type ContactsService } from './contacts';
import { opportunitiesApi, type OpportunitiesService } from './opportunities';

/**
 * Data services for the Account page's Contacts and Opportunities tabs.
 * Components read services from here (or receive them as a prop in tests)
 * instead of importing API clients directly — same pattern as
 * ./homeServices.ts.
 */
export interface AccountServices {
  contacts: ContactsService;
  opportunities: OpportunitiesService;
  /** True while the services above are local sample data (UI marks it). */
  usesSampleData: boolean;
}

// Localhost can serve sample data with ?mock=on
// (src/mocks/accountTabsMock.ts). Deployed hosts always use the real API.
const mockEnabled = isAccountTabsMockEnabled();

export const accountServices: AccountServices = {
  contacts: mockEnabled ? mockContactsApi : contactsApi,
  opportunities: mockEnabled ? mockOpportunitiesApi : opportunitiesApi,
  usesSampleData: mockEnabled,
};
