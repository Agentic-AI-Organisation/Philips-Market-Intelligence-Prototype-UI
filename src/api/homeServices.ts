import { isHomeMockEnabled, mockInsightsApi } from '~/mocks/insightsMock';

import { insightsApi, type InsightsService } from './insights';
import type { MeetingsService } from './meetings';

/**
 * Data services for the Home page. Components read services from here (or
 * receive them as a prop in tests) instead of importing API clients
 * directly.
 */
export interface HomeServices {
  insights: InsightsService;
  /**
   * null = the backend has no meetings endpoint yet; the Meetings tab is
   * shown disabled ("Coming soon"). Set this to the real meetingsApi once
   * the endpoint exists.
   */
  meetings: MeetingsService | null;
}

export const homeServices: HomeServices = {
  // Localhost can serve sample insights (src/mocks/insightsMock.ts —
  // HOME_MOCK_DEFAULT, or ?mock=on / ?mock=off). Deployed hosts always use
  // the real API.
  insights: isHomeMockEnabled() ? mockInsightsApi : insightsApi,
  meetings: null,
};
