import { axiosInstance, isAPIError } from '~/utils/apiClient';

import { ApiError } from './client';
import type { AccountSignal } from './signals';
import {
  toAvailableStandardSignals,
  type AvailableStandardSignal,
} from './standardColumnPreferencesMapping';

// Per-view signal-column visibility/order — the view-scoped sibling of
// standardColumnPreferences.ts, consulted only while a saved view is
// active (activeViewId !== null). The main "All accounts" view keeps
// using that global endpoint entirely unchanged. Notification
// subscriptions aren't view-scoped at all — see
// notificationSubscriptions.ts/useStandardSubscriptions.

export interface ViewStandardColumnPreference {
  view_id: string;
  standard_column_id: number;
  column_order: number;
  is_visible: boolean;
}

/** One visible standard column in the Columns picker's list — adds
 * signal_title (merged in server-side from the catalog) so a visible
 * column still has a title even with zero signal rows loaded anywhere
 * else in this view. The raw subscribe/preference-update responses stay
 * ViewStandardColumnPreference, which never carries a title. */
export interface ViewStandardColumnOverview extends ViewStandardColumnPreference {
  signal_title: string;
}

export interface ViewStandardColumnOptions {
  visible: ViewStandardColumnOverview[];
  available: AvailableStandardSignal[];
}

export interface ViewPersonalColumnPreference {
  view_id: string;
  signal_group_id: number;
  column_order: number;
  is_visible: boolean;
}

/** One visible personal column in the Columns picker's list — adds
 * signal_title (merged in server-side; the per-view order table has no
 * title column of its own) so a visible column still has a title even
 * with zero signal rows loaded anywhere else in this view. The raw add/
 * preference-update responses stay ViewPersonalColumnPreference, which
 * never carries a title. */
export interface ViewPersonalColumnOverview extends ViewPersonalColumnPreference {
  signal_title: string;
}

export interface AvailablePersonalSignal {
  signal_group_id: number;
  signal_title: string;
  signal_prompt: string;
}

export interface ViewPersonalColumnOptions {
  visible: ViewPersonalColumnOverview[];
  available: AvailablePersonalSignal[];
}

type Method = 'get' | 'post' | 'put' | 'patch';

async function req<T>(method: Method, url: string, data?: unknown): Promise<T> {
  try {
    const response = await axiosInstance.request<T>({ method, url, data });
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

function path(viewId: string, rest: string): string {
  return `/account-views/${encodeURIComponent(viewId)}${rest}`;
}

export const accountViewSignalsApi = {
  // GET /account-views/{view_id}/signals — this view's own signal columns
  // for the given accounts, the view-scoped equivalent of GET /personal-signals.
  listSignals: (
    viewId: string,
    accountIds: string[]
  ): Promise<AccountSignal[]> => {
    const qs = accountIds
      .map((id) => `account_id=${encodeURIComponent(id)}`)
      .join('&');
    return req<AccountSignal[]>(
      'get',
      path(viewId, `/signals${qs ? `?${qs}` : ''}`)
    );
  },

  // GET /account-views/{view_id}/standard-signals — this view's visible
  // standard columns plus the catalog entries it hasn't added yet.
  listStandardColumnOptions: async (
    viewId: string
  ): Promise<ViewStandardColumnOptions> => {
    const raw = await req<{ visible: unknown; available: unknown }>(
      'get',
      path(viewId, '/standard-signals')
    );
    return {
      visible: Array.isArray(raw?.visible)
        ? (raw.visible as ViewStandardColumnOverview[])
        : [],
      available: toAvailableStandardSignals(raw?.available),
    };
  },

  // POST /account-views/{view_id}/standard-signals/{id}/subscribe — opt
  // this view into one catalog entry, idempotent.
  addStandardSignal: (viewId: string, standardColumnId: number) =>
    req<ViewStandardColumnPreference>(
      'post',
      path(
        viewId,
        `/standard-signals/${encodeURIComponent(standardColumnId)}/subscribe`
      )
    ),

  // PUT /account-views/{view_id}/standard-signals/{id}/preference — show/hide
  // and/or reorder one standard column within this view only.
  setStandardColumnPreference: (
    viewId: string,
    standardColumnId: number,
    body: { column_order?: number; is_visible?: boolean }
  ) =>
    req<ViewStandardColumnPreference>(
      'put',
      path(
        viewId,
        `/standard-signals/${encodeURIComponent(standardColumnId)}/preference`
      ),
      body
    ),

  // GET /account-views/{view_id}/personal-signals/options — this view's
  // own personal-signal rows plus the caller's signal groups it hasn't
  // added yet.
  listPersonalSignalOptions: (
    viewId: string
  ): Promise<ViewPersonalColumnOptions> =>
    req<ViewPersonalColumnOptions>(
      'get',
      path(viewId, '/personal-signals/options')
    ),

  // GET /account-views/{view_id}/signal-config — this view's standard +
  // personal column options in one round trip, the view-scoped sibling of
  // signalConfigApi.get (subscriptions aren't used here — those have their
  // own hook, see useStandardSubscriptions).
  getSignalConfig: async (
    viewId: string
  ): Promise<{
    standard: ViewStandardColumnOptions;
    personal: ViewPersonalColumnOptions;
  }> => {
    const raw = await req<{
      standard: { visible: unknown; available: unknown };
      personal: { visible: unknown; available: unknown };
    }>('get', path(viewId, '/signal-config'));
    return {
      standard: {
        visible: Array.isArray(raw?.standard?.visible)
          ? (raw.standard.visible as ViewStandardColumnOverview[])
          : [],
        available: toAvailableStandardSignals(raw?.standard?.available),
      },
      personal: {
        visible: Array.isArray(raw?.personal?.visible)
          ? (raw.personal.visible as ViewPersonalColumnOverview[])
          : [],
        available: Array.isArray(raw?.personal?.available)
          ? (raw.personal.available as AvailablePersonalSignal[])
          : [],
      },
    };
  },

  // POST /account-views/{view_id}/personal-signals/{signal_group_id}/add —
  // opt this view into one of the caller's existing personal signal
  // groups, reusing its already-generated data (no regeneration). job_ids:
  // any of this view's accounts that didn't already have data for this
  // signal get a generation job triggered (empty when nothing needed
  // backfilling) — feed into signalGenerationTracker the same way a
  // manual refresh does.
  addPersonalSignal: (viewId: string, signalGroupId: number) =>
    req<ViewPersonalColumnPreference & { job_ids: string[] }>(
      'post',
      path(viewId, `/personal-signals/${encodeURIComponent(signalGroupId)}/add`)
    ),

  // PUT /account-views/{view_id}/personal-signals/{signal_group_id}/preference
  // — reorder and/or show/hide one of the caller's own personal signals
  // within this view only.
  setPersonalColumnPreference: (
    viewId: string,
    signalGroupId: number,
    body: { column_order?: number; is_visible?: boolean }
  ) =>
    req<ViewPersonalColumnPreference>(
      'put',
      path(
        viewId,
        `/personal-signals/${encodeURIComponent(signalGroupId)}/preference`
      ),
      body
    ),
};
