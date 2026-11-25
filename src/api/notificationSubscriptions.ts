import { axiosInstance, isAPIError } from '~/utils/apiClient';

import { ApiError } from './client';
import {
  standardSubscriptionPath,
  toStandardSubscriptions,
  type StandardSubscription,
} from './notificationSubscriptionsMapping';

export type { StandardSubscription } from './notificationSubscriptionsMapping';

// Standard-signal email subscriptions. Lives on research-api, gated by the
// acc_int.user role (not admin): every user manages only their own toggles.

async function req<T>(method: 'get' | 'patch', url: string): Promise<T> {
  try {
    const response = await axiosInstance.request<T>({ method, url });
    return response.data;
  } catch (error) {
    if (isAPIError(error)) {
      const body = error.response?.data as
        { detail?: unknown; message?: unknown } | undefined;
      const detail =
        typeof body?.detail === 'string'
          ? body.detail
          : typeof body?.message === 'string'
            ? body.message
            : error.message;
      throw new ApiError(error.response?.status ?? 0, detail);
    }
    throw error;
  }
}

export const notificationSubscriptionsApi = {
  // GET /notification-subscriptions — every standard title with the caller's
  // own state (false if never toggled).
  list: async (): Promise<StandardSubscription[]> =>
    toStandardSubscriptions(
      await req<unknown>('get', '/notification-subscriptions')
    ),

  // PATCH /notification-subscriptions/{signal_title}/enable — idempotent, no
  // body. 404 for an unknown title.
  enable: (signalTitle: string) =>
    req<StandardSubscription>(
      'patch',
      standardSubscriptionPath(signalTitle, 'enable')
    ),

  // PATCH /notification-subscriptions/{signal_title}/disable — idempotent, no
  // body. 404 for an unknown title.
  disable: (signalTitle: string) =>
    req<StandardSubscription>(
      'patch',
      standardSubscriptionPath(signalTitle, 'disable')
    ),
};
