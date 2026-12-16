// Prototype config: no SSO, and both "base URLs" point at the in-memory mock
// backend (see src/mock/) instead of a real research-api / chatquery-api.
export interface AppConfig {
  ENABLE_SSO: boolean;
  API_BASE_URL: string;
  CHATQUERY_API_BASE_URL: string;
  /**
   * The real UI's local-dev documents mock (src/api/mock/). Off here: the
   * prototype's own mock backend (src/mock/documentsApi.ts) serves documents,
   * so chat answers can use them.
   */
  USE_MOCK_DOCUMENTS?: boolean;
  /** Messages per chat before the user must start a new one (real UI: 50). */
  CHAT_MESSAGE_LIMIT?: number;
  /** Show the "nearly used up" warning at this % of the limit. */
  CHAT_LIMIT_WARNING_PERCENT?: number;
}

export const appConfigs: AppConfig = {
  ENABLE_SSO: false,
  API_BASE_URL: 'mock://research-api',
  CHATQUERY_API_BASE_URL: 'mock://chatquery-api',
  USE_MOCK_DOCUMENTS: false,
  CHAT_MESSAGE_LIMIT: 50,
  CHAT_LIMIT_WARNING_PERCENT: 85,
};
