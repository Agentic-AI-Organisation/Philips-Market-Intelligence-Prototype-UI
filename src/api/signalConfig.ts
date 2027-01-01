import { axiosInstance, isAPIError } from '~/utils/apiClient';

import { ApiError } from './client';
import {
  toAvailableStandardSignals,
  type AvailableStandardSignal,
} from './standardColumnPreferencesMapping';

// GET /signal-config — the "All accounts" bootstrap for the unified Columns
// panel: this user's standard + personal column preferences in one round
// trip, the global sibling of accountViewSignalsApi.getSignalConfig.

export interface StandardSignalOverview {
  standard_column_id: number;
  column_order: number;
  is_visible: boolean;
  /** Merged in server-side from the catalog, so a visible column with zero
   * signal rows loaded anywhere else still has a title to render. */
  signal_title: string;
}

export interface PersonalSignalOverview {
  signal_group_id: number;
  column_order: number;
  is_visible: boolean;
  /** Already lives on the same Account_signals_personal row — present even
   * with zero signal rows loaded anywhere else. */
  signal_title: string;
}

export interface PersonalSignalAvailable {
  signal_group_id: number;
  signal_title: string;
  signal_prompt: string;
}

export interface GlobalSignalConfig {
  standard: {
    visible: StandardSignalOverview[];
    available: AvailableStandardSignal[];
  };
  personal: {
    visible: PersonalSignalOverview[];
    available: PersonalSignalAvailable[];
  };
}

async function req<T>(url: string): Promise<T> {
  try {
    const response = await axiosInstance.request<T>({ method: 'get', url });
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

function isStandardSignalOverview(v: unknown): v is StandardSignalOverview {
  return (
    !!v &&
    typeof v === 'object' &&
    typeof (v as Record<string, unknown>).standard_column_id === 'number'
  );
}

function isPersonalSignalOverview(v: unknown): v is PersonalSignalOverview {
  return (
    !!v &&
    typeof v === 'object' &&
    typeof (v as Record<string, unknown>).signal_group_id === 'number'
  );
}

function isPersonalSignalAvailable(v: unknown): v is PersonalSignalAvailable {
  return (
    !!v &&
    typeof v === 'object' &&
    typeof (v as Record<string, unknown>).signal_group_id === 'number' &&
    typeof (v as Record<string, unknown>).signal_title === 'string' &&
    typeof (v as Record<string, unknown>).signal_prompt === 'string'
  );
}

export const signalConfigApi = {
  get: async (): Promise<GlobalSignalConfig> => {
    const raw = await req<{
      standard: { visible: unknown; available: unknown };
      personal: { visible: unknown; available: unknown };
    }>('/signal-config');
    return {
      standard: {
        visible: Array.isArray(raw?.standard?.visible)
          ? raw.standard.visible.filter(isStandardSignalOverview)
          : [],
        available: toAvailableStandardSignals(raw?.standard?.available),
      },
      personal: {
        visible: Array.isArray(raw?.personal?.visible)
          ? raw.personal.visible.filter(isPersonalSignalOverview)
          : [],
        available: Array.isArray(raw?.personal?.available)
          ? raw.personal.available.filter(isPersonalSignalAvailable)
          : [],
      },
    };
  },
};
