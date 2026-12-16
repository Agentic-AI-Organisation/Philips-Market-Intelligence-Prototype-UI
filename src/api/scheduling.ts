import { axiosInstance, isAPIError } from '~/utils/apiClient';

import { ApiError } from './client';

export type FrequencyType = 'daily' | 'weekly' | 'monthly' | 'custom_interval';
export type LastRunStatus = 'dispatched' | 'dispatch_failed' | null;

export interface ScheduleConfig {
  id: number;
  account_id: string;
  research_group_id: string;
  is_enabled: boolean;
  frequency_type: FrequencyType;
  days_of_week: string | null;
  day_of_month: number | null;
  interval_days: number | null;
  time_of_day: string;
  timezone: string;
  next_run_at: string | null;
  last_triggered_at: string | null;
  last_run_id: string | null;
  last_run_status: LastRunStatus;
  created_at: string;
  updated_at: string;
  created_by: string;
  updated_by: string;
}

export interface CreateSchedulePayload {
  account_id: string;
  research_group_id: string;
  frequency_type: FrequencyType;
  days_of_week?: string | null;
  day_of_month?: number | null;
  interval_days?: number | null;
  time_of_day: string;
  timezone: string;
}

export type BulkCreateSchedulePayload = Omit<
  CreateSchedulePayload,
  'account_id'
> & {
  account_ids: string[];
};

export type BulkItemStatus = 'created' | 'conflict' | 'account_not_found';

export interface BulkCreateItemResult {
  account_id: string;
  status: BulkItemStatus;
  schedule: ScheduleConfig | null;
  reason: string | null;
}

export interface BulkCreateResponse {
  requested: number;
  created: number;
  results: BulkCreateItemResult[];
}

export type ScheduleCoverage = Record<string, string[]>;

export type UpdateSchedulePayload = Partial<
  Omit<CreateSchedulePayload, 'account_id' | 'research_group_id'>
>;

export type StatusFilter = 'enabled' | 'paused' | 'all';

export interface ListSchedulesParams {
  account_id?: string;
  research_group_id?: string;
  status: StatusFilter;
  limit: number;
  offset: number;
}

export const MODELS = [
  'gpt-5.2',
  'gpt-5.4',
  'gpt-5.5',
  'gpt-5.6-luna',
  'gpt-6.2-astra',
] as const;
export const EFFORTS = ['low', 'medium', 'high', 'xhigh'] as const;

export type ModelName = (typeof MODELS)[number];
export type Effort = (typeof EFFORTS)[number];

export interface ResearchAreaModelConfig {
  research_group_id: string;
  name: string;
  model: ModelName;
  effort: Effort;
  updated_at: string;
}

export interface UnscheduledAccount {
  account_id: string;
  name: string;
}

export type TriggerType = 'on_demand' | 'scheduled';

export type JobStatus =
  | 'queued'
  | 'processing'
  | 'in_progress'
  | 'completed'
  | 'failed'
  | 'dead_letter';

export interface RunHistoryJob {
  job_id: string;
  account_id: string;
  research_group_id: string;
  trigger_type: TriggerType;
  triggered_by: string;
  status: JobStatus;
  created_at: string;
  started_at: string | null;
  completed_at: string | null;
  error_message: string | null;
}

export interface ListRunHistoryParams {
  trigger_type?: TriggerType;
  days?: number;
  account_id?: string;
  research_group_id?: string;
  limit: number;
  offset: number;
}

type Method = 'get' | 'post' | 'patch';

async function req<T>(
  method: Method,
  url: string,
  options?: { params?: Record<string, unknown>; data?: unknown }
): Promise<T> {
  try {
    const response = await axiosInstance.request<T>({
      method,
      url,
      params: options?.params,
      data: options?.data,
    });
    return response.data;
  } catch (error) {
    if (isAPIError(error)) {
      const detail =
        (error.response?.data as { detail?: string } | undefined)?.detail ??
        error.message;
      throw new ApiError(error.response?.status ?? 0, detail);
    }
    throw error;
  }
}

function statusParam(status: StatusFilter): boolean | undefined {
  if (status === 'enabled') return true;
  if (status === 'paused') return false;
  return undefined;
}

// No dedicated coverage endpoint exists on the backend — paging the enabled
// list instead (limit caps at 500 per the API).
export async function fetchScheduleCoverage(): Promise<ScheduleCoverage> {
  const coverage: ScheduleCoverage = {};
  const limit = 500;
  let offset = 0;
  for (;;) {
    const page = await schedulingApi.listSchedules({
      status: 'enabled',
      limit,
      offset,
    });
    for (const row of page)
      (coverage[row.research_group_id] ??= []).push(row.account_id);
    if (page.length < limit) break;
    offset += limit;
  }
  return coverage;
}

// POST /schedule-config — bulk create. Always 201, even on partial success:
// per-account outcomes live in results[]. A whole-request 404 means the
// research area itself doesn't exist.
export async function createSchedulesBulk(
  payload: BulkCreateSchedulePayload
): Promise<BulkCreateResponse> {
  return req<BulkCreateResponse>('post', '/schedule-config', {
    data: payload,
  });
}

export const schedulingApi = {
  // GET /schedule-config — enabled only by default; omit the flag for all.
  listSchedules: (params: ListSchedulesParams) =>
    req<ScheduleConfig[]>('get', '/schedule-config', {
      params: {
        account_id: params.account_id,
        research_group_id: params.research_group_id,
        is_enabled: statusParam(params.status),
        limit: params.limit,
        offset: params.offset,
      },
    }),

  // One enabled schedule per (account, area) pair at most — returns it or
  // null. Used for the next-run line on the account screen.
  scheduleForPair: async (
    accountId: string,
    researchAreaId: string
  ): Promise<ScheduleConfig | null> => {
    const rows = await schedulingApi.listSchedules({
      account_id: accountId,
      research_group_id: researchAreaId,
      status: 'enabled',
      limit: 100,
      offset: 0,
    });
    return rows[0] ?? null;
  },

  // Coverage is derived client-side (see fetchScheduleCoverage) — there is no
  // GET /schedule-config/coverage route on the backend.

  // Bulk create (see createSchedulesBulk) — one shared config for every
  // account in account_ids.
  createSchedulesBulk,

  // PATCH /schedule-config/{id} — partial update, send only what changed.
  updateSchedule: (id: number, payload: UpdateSchedulePayload) =>
    req<ScheduleConfig>('patch', `/schedule-config/${id}`, { data: payload }),

  // PATCH /schedule-config/{id}/enable — idempotent; 409 on conflict.
  enableSchedule: (id: number) =>
    req<ScheduleConfig>('patch', `/schedule-config/${id}/enable`),

  // PATCH /schedule-config/{id}/disable — idempotent no-op when paused.
  disableSchedule: (id: number) =>
    req<ScheduleConfig>('patch', `/schedule-config/${id}/disable`),

  // GET /research-areas/model-config — one row per research area.
  listModelConfig: () =>
    req<ResearchAreaModelConfig[]>('get', '/research-areas/model-config'),

  // GET /research-areas/{id}/unscheduled-accounts — live list of accounts
  // with no enabled schedule for the area. No pagination.
  listUnscheduledAccounts: (researchAreaId: string) =>
    req<UnscheduledAccount[]>(
      'get',
      `/research-areas/${encodeURIComponent(researchAreaId)}/unscheduled-accounts`
    ),

  // GET /run-history — every research run, newest first. No total count:
  // fewer rows than limit means no next page.
  listRunHistory: (params: ListRunHistoryParams) =>
    req<RunHistoryJob[]>('get', '/run-history', {
      params: {
        trigger_type: params.trigger_type,
        days: params.days,
        account_id: params.account_id,
        research_group_id: params.research_group_id,
        limit: params.limit,
        offset: params.offset,
      },
    }),

  // PATCH /research-areas/{id}/model-config — set either or both fields.
  updateModelConfig: (
    researchAreaId: string,
    payload: Partial<Pick<ResearchAreaModelConfig, 'model' | 'effort'>>
  ) =>
    req<ResearchAreaModelConfig>(
      'patch',
      `/research-areas/${encodeURIComponent(researchAreaId)}/model-config`,
      { data: payload }
    ),

  // GET /account-signal-schedule
  getAccountSignalSchedule: () =>
    req<AccountSignalSchedule>('get', '/account-signal-schedule'),

  // PATCH /account-signal-schedule
  updateAccountSignalSchedule: (payload: UpdateAccountSignalSchedulePayload) =>
    req<AccountSignalSchedule>('patch', '/account-signal-schedule', {
      data: payload,
    }),

  // GET /notification-schedule — the one global schedule for account-signal
  // notification emails (no account/user scope).
  getNotificationSchedule: () =>
    req<NotificationSchedule>('get', '/notification-schedule'),

  // PATCH /notification-schedule — partial update; omitted fields keep their
  // value. Accepts is_enabled, frequency_type, days_of_week, time_of_day,
  // timezone (no day_of_month / interval_days).
  updateNotificationSchedule: (payload: UpdateNotificationSchedulePayload) =>
    req<NotificationSchedule>('patch', '/notification-schedule', {
      data: payload,
    }),

  // GET /account-sync/status — load status of the ADL → account graph ETL
  // (written by research-agent). 'never_run' until the first run.
  getAccountGraphStatus: () =>
    req<AccountGraphStatus>('get', '/account-sync/status'),

  // GET /account-sync/schedule — the ETL's one global schedule row.
  getAccountGraphSchedule: () =>
    req<AccountGraphSchedule>('get', '/account-sync/schedule'),

  // PATCH /account-sync/schedule — partial update; omitted fields keep
  // their value. next_run_at is recomputed when a cadence field changes.
  updateAccountGraphSchedule: (payload: UpdateAccountGraphSchedulePayload) =>
    req<AccountGraphSchedule>('patch', '/account-sync/schedule', {
      data: payload,
    }),
};

/**
 * GET /account-sync/status. `status` is lower-cased by the API: 'never_run',
 * 'loading', or whatever research-agent last recorded (e.g. 'ready',
 * 'failed'). `error` is set when the last run failed.
 */
export interface AccountGraphStatus {
  status: string;
  error: string | null;
  updated_at: string | null;
}

/** GET/PATCH /account-sync/schedule — same columns as the other schedules. */
export type AccountGraphSchedule = NotificationSchedule;
export type UpdateAccountGraphSchedulePayload =
  UpdateNotificationSchedulePayload;

/**
 * GET/PATCH /notification-schedule. Same columns as the account-signal
 * schedule; the backend also allows 'monthly' and 'custom_interval', though
 * this UI edits daily/weekly only (PATCH can't set day_of_month or
 * interval_days).
 */
export interface NotificationSchedule extends Omit<
  AccountSignalSchedule,
  'frequency_type'
> {
  frequency_type: 'daily' | 'weekly' | 'monthly' | 'custom_interval';
}

export interface UpdateNotificationSchedulePayload {
  is_enabled?: boolean;
  frequency_type?: 'daily' | 'weekly' | 'monthly' | 'custom_interval';
  days_of_week?: string | null;
  time_of_day?: string;
  timezone?: string;
}

export interface AccountSignalSchedule {
  id: number;
  is_enabled: boolean;
  frequency_type: 'daily' | 'weekly';
  days_of_week: string | null;
  day_of_month: number | null;
  interval_days: number | null;
  time_of_day: string;
  timezone: string;
  next_run_at: string | null;
  last_triggered_at: string | null;
  last_run_id: string | null;
  last_run_status: string | null;
  created_at: string;
  updated_at: string;
}

export interface UpdateAccountSignalSchedulePayload {
  is_enabled?: boolean;
  frequency_type?: 'daily' | 'weekly';
  days_of_week?: string | null;
  day_of_month?: number | null;
  interval_days?: number | null;
  time_of_day?: string;
  timezone?: string;
}
