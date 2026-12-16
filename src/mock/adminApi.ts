/**
 * research-api admin endpoints (all gated by acc_int.admin): research
 * schedules, research-area model config, unscheduled accounts, run history,
 * the account-signal refresh schedule and the notification schedule.
 */

import {
  EFFORTS,
  MODELS,
  type AccountSignalSchedule,
  type BulkCreateItemResult,
  type FrequencyType,
  type NotificationSchedule,
  type ScheduleConfig,
} from '~/api/scheduling';
import { computeNextRunAt } from '~/utils/scheduleTime';

import { ACCOUNTS, findAccount } from './data/accounts';
import { MODEL_CONFIGS, findArea } from './data/research';
import { allJobs } from './runHistory';
import { notFound, reply, route, type MockRequest } from './server';
import {
  CURRENT_USER,
  bodyOf,
  daysAgoIso,
  nowIso,
  queryBool,
  queryInt,
  queryOne,
  requireAdmin,
  unprocessable,
  uuid,
} from './util';

/** Every route here is admin-gated, like the routers mounted with RESEARCH_ADMIN_ROLE. */
function adminRoute(
  method: string,
  pattern: string,
  handler: (req: MockRequest) => unknown
) {
  route('research', method, pattern, (req) => {
    requireAdmin();
    return handler(req);
  });
}

const FREQUENCIES: FrequencyType[] = ['daily', 'weekly', 'monthly', 'custom_interval'];
const WEEKDAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];

function normalizeTime(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const m = value.trim().match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?/);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  return `${String(h).padStart(2, '0')}:${m[2]}:${m[3] ?? '00'}`;
}

interface Cadence {
  frequency_type: string;
  days_of_week: string | null;
  day_of_month: number | null;
  interval_days: number | null;
}

/** Returns an error message, or null when the cadence is valid. */
function cadenceError(row: Cadence): string | null {
  if (!FREQUENCIES.includes(row.frequency_type as FrequencyType)) {
    return `frequency_type must be one of ${FREQUENCIES.join(', ')}`;
  }
  switch (row.frequency_type) {
    case 'weekly': {
      if (!row.days_of_week) return 'days_of_week is required for weekly schedules';
      const bad = row.days_of_week
        .split(',')
        .map((d) => d.trim().toLowerCase())
        .filter((d) => !WEEKDAYS.includes(d));
      if (bad.length) return `Invalid day(s) of week: ${bad.join(', ')}`;
      return null;
    }
    case 'monthly':
      if (!row.day_of_month || row.day_of_month < 1 || row.day_of_month > 28) {
        return 'day_of_month must be between 1 and 28';
      }
      return null;
    case 'custom_interval':
      if (!row.interval_days || row.interval_days < 1) {
        return 'interval_days must be greater than 0';
      }
      return null;
    default:
      return null;
  }
}

/** Keeps only the cadence field the frequency uses (like the backend). */
function tidyCadence<T extends Cadence>(row: T): T {
  if (row.frequency_type !== 'weekly') row.days_of_week = null;
  if (row.frequency_type !== 'monthly') row.day_of_month = null;
  if (row.frequency_type !== 'custom_interval') row.interval_days = null;
  return row;
}

function nextRun(row: Parameters<typeof computeNextRunAt>[0]): string | null {
  try {
    return computeNextRunAt(row)?.toISOString() ?? null;
  } catch {
    return null;
  }
}

function numOrNull(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

// ---------------------------------------------------------------------------
// Research schedules
// ---------------------------------------------------------------------------

type ScheduleSeed = Pick<
  ScheduleConfig,
  'account_id' | 'research_group_id' | 'is_enabled' | 'frequency_type' | 'time_of_day' | 'timezone'
> &
  Partial<ScheduleConfig>;

const SEEDS: ScheduleSeed[] = [
  { account_id: 'Acc_001', research_group_id: 'RG_001', is_enabled: true, frequency_type: 'weekly', days_of_week: 'monday,thursday', time_of_day: '06:00:00', timezone: 'America/New_York', last_triggered_at: daysAgoIso(1.2), last_run_status: 'dispatched' },
  { account_id: 'Acc_001', research_group_id: 'RG_002', is_enabled: true, frequency_type: 'monthly', day_of_month: 1, time_of_day: '05:00:00', timezone: 'America/Chicago', last_triggered_at: daysAgoIso(24), last_run_status: 'dispatched' },
  { account_id: 'Acc_002', research_group_id: 'RG_001', is_enabled: true, frequency_type: 'daily', time_of_day: '07:30:00', timezone: 'America/Chicago', last_triggered_at: daysAgoIso(0.4), last_run_status: 'dispatched' },
  { account_id: 'Acc_002', research_group_id: 'RG_001', is_enabled: false, frequency_type: 'weekly', days_of_week: 'friday', time_of_day: '09:00:00', timezone: 'America/Chicago', last_triggered_at: daysAgoIso(120), last_run_status: 'dispatched', created_at: '2026-05-01T00:00:00Z' },
  { account_id: 'Acc_002', research_group_id: 'RG_002', is_enabled: true, frequency_type: 'monthly', day_of_month: 1, time_of_day: '05:00:00', timezone: 'America/Chicago', last_triggered_at: daysAgoIso(24), last_run_status: 'dispatched' },
  { account_id: 'Acc_003', research_group_id: 'RG_003', is_enabled: true, frequency_type: 'custom_interval', interval_days: 10, time_of_day: '06:00:00', timezone: 'America/Chicago', last_triggered_at: daysAgoIso(4), last_run_status: 'dispatch_failed' },
  { account_id: 'Acc_004', research_group_id: 'RG_001', is_enabled: true, frequency_type: 'weekly', days_of_week: 'monday,wednesday,friday', time_of_day: '08:00:00', timezone: 'America/Los_Angeles', last_triggered_at: daysAgoIso(1.5), last_run_status: 'dispatched' },
  { account_id: 'Acc_005', research_group_id: 'RG_004', is_enabled: false, frequency_type: 'monthly', day_of_month: 15, time_of_day: '06:00:00', timezone: 'America/Chicago', last_triggered_at: daysAgoIso(70), last_run_status: 'dispatch_failed' },
  { account_id: 'Acc_006', research_group_id: 'RG_002', is_enabled: true, frequency_type: 'monthly', day_of_month: 28, time_of_day: '22:00:00', timezone: 'America/Detroit', last_triggered_at: null, last_run_status: null },
  { account_id: 'Acc_007', research_group_id: 'RG_001', is_enabled: true, frequency_type: 'daily', time_of_day: '06:00:00', timezone: 'America/Los_Angeles', last_triggered_at: daysAgoIso(0.6), last_run_status: 'dispatched' },
  { account_id: 'Acc_010', research_group_id: 'RG_003', is_enabled: true, frequency_type: 'weekly', days_of_week: 'tuesday', time_of_day: '07:00:00', timezone: 'America/Chicago', last_triggered_at: daysAgoIso(6), last_run_status: 'dispatched' },
  { account_id: 'Acc_011', research_group_id: 'RG_001', is_enabled: true, frequency_type: 'weekly', days_of_week: 'monday,thursday', time_of_day: '09:00:00', timezone: 'Europe/London', last_triggered_at: daysAgoIso(1.3), last_run_status: 'dispatched' },
  { account_id: 'Acc_012', research_group_id: 'RG_004', is_enabled: false, frequency_type: 'custom_interval', interval_days: 14, time_of_day: '06:30:00', timezone: 'Europe/Berlin', last_triggered_at: daysAgoIso(85), last_run_status: 'dispatched' },
  ...ACCOUNTS.slice(12, 412).map<ScheduleSeed>((a) => ({ account_id: a.account_id, research_group_id: 'RG_001', is_enabled: true, frequency_type: 'weekly', days_of_week: 'monday', time_of_day: '06:00:00', timezone: 'America/New_York', last_triggered_at: daysAgoIso(2), last_run_status: 'dispatched' })),
  ...ACCOUNTS.slice(12, 162).map<ScheduleSeed>((a) => ({ account_id: a.account_id, research_group_id: 'RG_002', is_enabled: true, frequency_type: 'monthly', day_of_month: 1, time_of_day: '05:00:00', timezone: 'America/Chicago', last_triggered_at: daysAgoIso(24), last_run_status: 'dispatched' })),
];

let nextScheduleId = 40;
const schedules: ScheduleConfig[] = SEEDS.map((seed) => {
  const row: ScheduleConfig = {
    id: nextScheduleId++,
    days_of_week: null,
    day_of_month: null,
    interval_days: null,
    next_run_at: null,
    last_triggered_at: null,
    last_run_id: null,
    last_run_status: null,
    created_at: '2026-08-01T00:00:00Z',
    updated_at: '2026-09-20T09:12:00Z',
    created_by: 'admin@philips.com',
    updated_by: 'admin@philips.com',
    ...seed,
  };
  row.last_run_id = row.last_triggered_at ? uuid() : null;
  row.next_run_at = row.is_enabled ? nextRun(row) : null;
  return row;
});

const CONFLICT_MESSAGE =
  'An enabled schedule already exists for this account and research area.';

function findSchedule(id: string): ScheduleConfig {
  const row = schedules.find((s) => s.id === Number(id));
  if (!row) throw notFound(`Schedule ${id} not found`);
  return row;
}

function hasOtherEnabled(accountId: string, areaId: string, excludeId?: number) {
  return schedules.some(
    (s) =>
      s.is_enabled &&
      s.account_id === accountId &&
      s.research_group_id === areaId &&
      s.id !== excludeId
  );
}

adminRoute('GET', '/schedule-config', (req) => {
  const accountId = queryOne(req, 'account_id');
  const areaId = queryOne(req, 'research_group_id');
  const isEnabled = queryBool(req, 'is_enabled');
  const limit = Math.min(queryInt(req, 'limit', 100), 500);
  const offset = Math.max(0, queryInt(req, 'offset', 0));
  return schedules
    .filter((s) => !accountId || s.account_id === accountId)
    .filter((s) => !areaId || s.research_group_id === areaId)
    .filter((s) => isEnabled === undefined || s.is_enabled === isEnabled)
    .sort((a, b) => b.id - a.id)
    .slice(offset, offset + limit);
});

adminRoute('POST', '/schedule-config', (req) => {
  const body = bodyOf(req);
  const areaId = typeof body.research_group_id === 'string' ? body.research_group_id : '';
  if (!findArea(areaId)) return notFound(`Research area ${areaId} not found`);
  const accountIds = Array.isArray(body.account_ids)
    ? body.account_ids.filter((x): x is string => typeof x === 'string')
    : [];
  if (accountIds.length === 0) return unprocessable('account_ids must not be empty', ['body', 'account_ids']);
  const time = normalizeTime(body.time_of_day ?? '06:00');
  if (!time) return unprocessable('time_of_day must be HH:MM', ['body', 'time_of_day']);
  const cadence = tidyCadence({
    frequency_type: String(body.frequency_type ?? ''),
    days_of_week: typeof body.days_of_week === 'string' ? body.days_of_week : null,
    day_of_month: numOrNull(body.day_of_month),
    interval_days: numOrNull(body.interval_days),
  });
  const err = cadenceError(cadence);
  if (err) return unprocessable(err);
  const timezone = typeof body.timezone === 'string' && body.timezone ? body.timezone : 'UTC';
  const now = nowIso();
  const results: BulkCreateItemResult[] = [];
  for (const accountId of new Set(accountIds)) {
    if (!findAccount(accountId)) {
      results.push({ account_id: accountId, status: 'account_not_found', schedule: null, reason: `Account ${accountId} not found` });
      continue;
    }
    if (hasOtherEnabled(accountId, areaId)) {
      results.push({ account_id: accountId, status: 'conflict', schedule: null, reason: CONFLICT_MESSAGE });
      continue;
    }
    const row: ScheduleConfig = {
      id: nextScheduleId++,
      account_id: accountId,
      research_group_id: areaId,
      is_enabled: true,
      frequency_type: cadence.frequency_type as FrequencyType,
      days_of_week: cadence.days_of_week,
      day_of_month: cadence.day_of_month,
      interval_days: cadence.interval_days,
      time_of_day: time,
      timezone,
      next_run_at: null,
      last_triggered_at: null,
      last_run_id: null,
      last_run_status: null,
      created_at: now,
      updated_at: now,
      created_by: CURRENT_USER,
      updated_by: CURRENT_USER,
    };
    row.next_run_at = nextRun(row);
    schedules.push(row);
    results.push({ account_id: accountId, status: 'created', schedule: row, reason: null });
  }
  return reply(201, {
    requested: results.length,
    created: results.filter((r) => r.status === 'created').length,
    results,
  });
});

adminRoute('PATCH', '/schedule-config/:id', (req) => {
  const row = findSchedule(req.params.id);
  const body = bodyOf(req);
  if (Object.keys(body).length === 0) return row;
  const updated: ScheduleConfig = { ...row };
  if (body.frequency_type !== undefined) updated.frequency_type = body.frequency_type as FrequencyType;
  if (body.days_of_week !== undefined) updated.days_of_week = (body.days_of_week as string | null) ?? null;
  if (body.day_of_month !== undefined) updated.day_of_month = numOrNull(body.day_of_month);
  if (body.interval_days !== undefined) updated.interval_days = numOrNull(body.interval_days);
  if (body.time_of_day !== undefined) {
    const time = normalizeTime(body.time_of_day);
    if (!time) return unprocessable('time_of_day must be HH:MM', ['body', 'time_of_day']);
    updated.time_of_day = time;
  }
  if (typeof body.timezone === 'string' && body.timezone) updated.timezone = body.timezone;
  tidyCadence(updated);
  const err = cadenceError(updated);
  if (err) return unprocessable(err);
  updated.updated_at = nowIso();
  updated.updated_by = CURRENT_USER;
  updated.next_run_at = updated.is_enabled ? nextRun(updated) : null;
  Object.assign(row, updated);
  return row;
});

adminRoute('PATCH', '/schedule-config/:id/enable', (req) => {
  const row = findSchedule(req.params.id);
  if (row.is_enabled) return row;
  if (hasOtherEnabled(row.account_id, row.research_group_id, row.id)) {
    return reply(409, { detail: CONFLICT_MESSAGE });
  }
  row.is_enabled = true;
  row.next_run_at = nextRun(row);
  row.updated_at = nowIso();
  row.updated_by = CURRENT_USER;
  return row;
});

adminRoute('PATCH', '/schedule-config/:id/disable', (req) => {
  const row = findSchedule(req.params.id);
  if (!row.is_enabled) return row;
  row.is_enabled = false;
  row.next_run_at = null;
  row.updated_at = nowIso();
  row.updated_by = CURRENT_USER;
  return row;
});

adminRoute('GET', '/research-areas/:areaId/unscheduled-accounts', (req) => {
  const { areaId } = req.params;
  if (!findArea(areaId)) return notFound(`Research area ${areaId} not found`);
  const scheduled = new Set(
    schedules
      .filter((s) => s.is_enabled && s.research_group_id === areaId)
      .map((s) => s.account_id)
  );
  return ACCOUNTS.filter((a) => !scheduled.has(a.account_id)).map((a) => ({
    account_id: a.account_id,
    name: a.hospital_name,
  }));
});

// ---------------------------------------------------------------------------
// Research-area model config
// ---------------------------------------------------------------------------

adminRoute('GET', '/research-areas/model-config', () => MODEL_CONFIGS);

adminRoute('PATCH', '/research-areas/:areaId/model-config', (req) => {
  const row = MODEL_CONFIGS.find((m) => m.research_group_id === req.params.areaId);
  if (!row) return notFound(`Research area ${req.params.areaId} not found`);
  const body = bodyOf(req);
  if (body.model === undefined && body.effort === undefined) return row;
  if (body.model !== undefined && !(MODELS as readonly unknown[]).includes(body.model)) {
    return unprocessable(`model must be one of ${MODELS.join(', ')}`, ['body', 'model']);
  }
  if (body.effort !== undefined && !(EFFORTS as readonly unknown[]).includes(body.effort)) {
    return unprocessable(`effort must be one of ${EFFORTS.join(', ')}`, ['body', 'effort']);
  }
  if (body.model !== undefined) row.model = body.model as typeof row.model;
  if (body.effort !== undefined) row.effort = body.effort as typeof row.effort;
  row.updated_at = nowIso();
  return row;
});

// ---------------------------------------------------------------------------
// Run history
// ---------------------------------------------------------------------------

adminRoute('GET', '/run-history', (req) => {
  const triggerType = queryOne(req, 'trigger_type');
  const days = queryInt(req, 'days', 0);
  const accountId = queryOne(req, 'account_id');
  const areaId = queryOne(req, 'research_group_id');
  const limit = Math.min(queryInt(req, 'limit', 50), 500);
  const offset = Math.max(0, queryInt(req, 'offset', 0));
  const since = days > 0 ? Date.now() - days * 86_400_000 : undefined;
  return allJobs()
    .filter((j) => !triggerType || j.trigger_type === triggerType)
    .filter((j) => since === undefined || Date.parse(j.created_at) >= since)
    .filter((j) => !accountId || j.account_id === accountId)
    .filter((j) => !areaId || j.research_group_id === areaId)
    .slice(offset, offset + limit);
});

// ---------------------------------------------------------------------------
// Account-signal refresh schedule + notification schedule (one row each)
// ---------------------------------------------------------------------------

type GlobalSchedule = AccountSignalSchedule | NotificationSchedule;

function seedGlobal<T extends GlobalSchedule>(row: T): T {
  row.next_run_at = row.is_enabled ? nextRun(row) : null;
  return row;
}

const accountSignalSchedule: AccountSignalSchedule = seedGlobal({
  id: 1,
  is_enabled: true,
  frequency_type: 'weekly',
  days_of_week: 'monday',
  day_of_month: null,
  interval_days: null,
  time_of_day: '05:00:00',
  timezone: 'America/New_York',
  next_run_at: null,
  last_triggered_at: daysAgoIso(2.3),
  last_run_id: uuid(),
  last_run_status: 'dispatched',
  created_at: '2026-06-01T09:00:00Z',
  updated_at: '2026-09-12T11:20:00Z',
});

const notificationSchedule: NotificationSchedule = seedGlobal({
  id: 1,
  is_enabled: true,
  frequency_type: 'weekly',
  days_of_week: 'friday',
  day_of_month: null,
  interval_days: null,
  time_of_day: '08:00:00',
  timezone: 'Europe/Amsterdam',
  next_run_at: null,
  last_triggered_at: daysAgoIso(5),
  last_run_id: uuid(),
  last_run_status: 'dispatched',
  created_at: '2026-06-01T09:00:00Z',
  updated_at: '2026-09-12T11:20:00Z',
});

function patchGlobal(
  row: GlobalSchedule,
  body: Record<string, unknown>,
  allowed: readonly string[]
): unknown {
  const next = { ...row } as GlobalSchedule;
  if (typeof body.is_enabled === 'boolean') next.is_enabled = body.is_enabled;
  if (body.frequency_type !== undefined) {
    if (!allowed.includes(String(body.frequency_type))) {
      return unprocessable(`frequency_type must be one of ${allowed.join(', ')}`, ['body', 'frequency_type']);
    }
    next.frequency_type = body.frequency_type as 'daily' | 'weekly';
  }
  if (body.days_of_week !== undefined) next.days_of_week = (body.days_of_week as string | null) ?? null;
  if (body.day_of_month !== undefined) next.day_of_month = numOrNull(body.day_of_month);
  if (body.interval_days !== undefined) next.interval_days = numOrNull(body.interval_days);
  if (body.time_of_day !== undefined) {
    const time = normalizeTime(body.time_of_day);
    if (!time) return unprocessable('time_of_day must be HH:MM', ['body', 'time_of_day']);
    next.time_of_day = time;
  }
  if (typeof body.timezone === 'string' && body.timezone) next.timezone = body.timezone;
  tidyCadence(next);
  const err = cadenceError(next);
  if (err) return unprocessable(err);
  next.updated_at = nowIso();
  next.next_run_at = next.is_enabled ? nextRun(next) : null;
  Object.assign(row, next);
  return row;
}

adminRoute('GET', '/account-signal-schedule', () => accountSignalSchedule);
adminRoute('PATCH', '/account-signal-schedule', (req) =>
  patchGlobal(accountSignalSchedule, bodyOf(req), ['daily', 'weekly'])
);

adminRoute('GET', '/notification-schedule', () => notificationSchedule);
adminRoute('PATCH', '/notification-schedule', (req) =>
  patchGlobal(notificationSchedule, bodyOf(req), FREQUENCIES)
);

// ---------------------------------------------------------------------------
// ADL → account graph sync (status + its one global schedule)
// ---------------------------------------------------------------------------

const accountGraphSchedule: NotificationSchedule = seedGlobal({
  id: 1,
  is_enabled: true,
  frequency_type: 'daily',
  days_of_week: null,
  day_of_month: null,
  interval_days: null,
  time_of_day: '02:00:00',
  timezone: 'Europe/Amsterdam',
  next_run_at: null,
  last_triggered_at: daysAgoIso(0.4),
  last_run_id: uuid(),
  last_run_status: 'dispatched',
  created_at: '2026-06-01T09:00:00Z',
  updated_at: '2026-11-02T08:15:00Z',
});

adminRoute('GET', '/account-sync/status', () => ({
  status: 'ready',
  error: null,
  updated_at: accountGraphSchedule.last_triggered_at,
}));
adminRoute('GET', '/account-sync/schedule', () => accountGraphSchedule);
adminRoute('PATCH', '/account-sync/schedule', (req) =>
  patchGlobal(accountGraphSchedule, bodyOf(req), FREQUENCIES)
);
