import { appConfigs } from './appConfig';
import { msalInstance } from './msalConfig';

/**
 * The id sent as `user_id` on every chatquery-api call. With SSO on it is
 * the signed-in user's UPN; local dev (ENABLE_SSO false) falls back to a
 * stable placeholder so requests still validate.
 */
export function getUserId(): string {
  if (appConfigs.ENABLE_SSO === true) {
    const activeAccount = msalInstance.getActiveAccount();
    if (activeAccount?.username) {
      return activeAccount.username;
    }
  }
  return 'current-user';
}

/** Audit-logging session id for /query — opaque to the backend. */
export function generateSessionId(): string {
  return `session_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
}
