// Pure helpers for the standard-signal subscription API — no axios import,
// so they stay unit-testable on their own (see notificationSubscriptions.ts).

export interface StandardSubscription {
  signal_title: string;
  is_enabled: boolean;
}

/**
 * Normalizes GET /notification-subscriptions ({ subscriptions: [...] }) to a
 * plain list. Anything malformed yields [] (or is skipped) so a shape
 * mismatch can never crash the list.
 */
export function toStandardSubscriptions(data: unknown): StandardSubscription[] {
  if (data === null || typeof data !== 'object') return [];
  const list = (data as { subscriptions?: unknown }).subscriptions;
  if (!Array.isArray(list)) return [];
  return list.filter(
    (item): item is StandardSubscription =>
      item !== null &&
      typeof item === 'object' &&
      typeof (item as StandardSubscription).signal_title === 'string' &&
      typeof (item as StandardSubscription).is_enabled === 'boolean'
  );
}

/** PATCH path for enabling/disabling one standard title (title is URL-encoded). */
export function standardSubscriptionPath(
  signalTitle: string,
  action: 'enable' | 'disable'
): string {
  return `/notification-subscriptions/${encodeURIComponent(signalTitle)}/${action}`;
}
