// Prototype config: no SSO, and both "base URLs" point at the in-memory mock
// backend (see src/mock/) instead of a real research-api / chatquery-api.
export interface AppConfig {
  ENABLE_SSO: boolean;
  API_BASE_URL: string;
  CHATQUERY_API_BASE_URL: string;
}

export const appConfigs: AppConfig = {
  ENABLE_SSO: false,
  API_BASE_URL: 'mock://research-api',
  CHATQUERY_API_BASE_URL: 'mock://chatquery-api',
};
