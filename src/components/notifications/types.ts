/** UI shape shared by every subscription list, whatever API backs it. */
export interface SubscriptionItem {
  key: string;
  title: string;
  enabled: boolean;
  pending: boolean;
}
