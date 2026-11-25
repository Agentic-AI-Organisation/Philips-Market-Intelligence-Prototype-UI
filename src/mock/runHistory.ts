/**
 * GET /run-history data (job-service's Jobs table): ~600 generated jobs
 * plus a row for every on-demand trigger made in this session, whose
 * status follows the simulated run (queued -> in_progress -> completed).
 */

import type { JobStatus, RunHistoryJob, TriggerType } from '~/api/scheduling';

import { ACCOUNTS, NAMED_ACCOUNT_IDS } from './data/accounts';
import { RESEARCH_AREAS, peekRun } from './data/research';
import { CURRENT_USER, nowIso, uuid } from './util';

const ERROR_MESSAGES = [
  'Upstream research-agent timeout after 3 retries',
  'Model provider returned a 503 for this request',
  'No output returned by research-agent',
  'Research-agent reported an unhandled exception',
  'Request exceeded the configured timeout',
];

const JOB_STATUS_WEIGHTS: [JobStatus, number][] = [
  ['completed', 74],
  ['failed', 12],
  ['queued', 4],
  ['processing', 3],
  ['in_progress', 4],
  ['dead_letter', 3],
];

function randomInt(min: number, max: number) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function pickWeighted<T>(weights: [T, number][]): T {
  const total = weights.reduce((sum, [, w]) => sum + w, 0);
  let r = Math.random() * total;
  for (const [value, w] of weights) {
    if (r < w) return value;
    r -= w;
  }
  return weights[0][0];
}

function generate(count: number): RunHistoryJob[] {
  const now = Date.now();
  const day = 86_400_000;
  const areaIds = RESEARCH_AREAS.map((a) => a.research_group_id);
  const jobs: RunHistoryJob[] = [];
  for (let i = 0; i < count; i++) {
    // Most runs hit the named accounts / first few hundred scheduled ones.
    const accountId =
      Math.random() < 0.45
        ? NAMED_ACCOUNT_IDS[randomInt(0, NAMED_ACCOUNT_IDS.length - 1)]
        : ACCOUNTS[randomInt(12, 411)].account_id;
    const trigger_type: TriggerType = Math.random() < 0.8 ? 'scheduled' : 'on_demand';
    let status = pickWeighted(JOB_STATUS_WEIGHTS);
    const createdAtMs = now - randomInt(0, 45 * day);
    // Only very recent jobs can still be in flight.
    if (
      (status === 'queued' || status === 'processing' || status === 'in_progress') &&
      now - createdAtMs > 2 * 3_600_000
    ) {
      status = 'completed';
    }
    const hasStarted = status !== 'queued' && status !== 'dead_letter';
    const startedAtMs = hasStarted ? createdAtMs + randomInt(1, 10) * 1000 : null;
    const isTerminal = status === 'completed' || status === 'failed';
    const completedAtMs =
      isTerminal && startedAtMs ? startedAtMs + randomInt(40, 420) * 1000 : null;
    jobs.push({
      job_id: uuid(),
      account_id: accountId,
      research_group_id: areaIds[randomInt(0, areaIds.length - 1)],
      trigger_type,
      triggered_by: trigger_type === 'scheduled' ? 'scheduler' : CURRENT_USER,
      status,
      created_at: new Date(createdAtMs).toISOString(),
      started_at: startedAtMs ? new Date(startedAtMs).toISOString() : null,
      completed_at: completedAtMs ? new Date(completedAtMs).toISOString() : null,
      error_message:
        status === 'failed' || status === 'dead_letter'
          ? ERROR_MESSAGES[randomInt(0, ERROR_MESSAGES.length - 1)]
          : null,
    });
  }
  return jobs;
}

let jobs: RunHistoryJob[] | null = null;
const liveJobs: RunHistoryJob[] = [];

/** Adds the job-service row for a manual "Run now". */
export function recordOnDemandRun(runId: string, accountId: string, areaId: string) {
  liveJobs.push({
    job_id: runId,
    account_id: accountId,
    research_group_id: areaId,
    trigger_type: 'on_demand',
    triggered_by: CURRENT_USER,
    status: 'queued',
    created_at: nowIso(),
    started_at: null,
    completed_at: null,
    error_message: null,
  });
}

function refreshLive() {
  for (const job of liveJobs) {
    if (job.status === 'completed') continue;
    const run = peekRun(job.account_id, job.research_group_id);
    if (run && run.run_id === job.job_id) {
      if (run.status === 'success') {
        job.status = 'completed';
        job.started_at = job.started_at ?? run.started_at;
        job.completed_at = run.completed_at;
      } else if (run.status === 'running') {
        job.status = 'in_progress';
        job.started_at = run.started_at;
      }
    } else {
      // Superseded / unknown — treat as finished.
      job.status = 'completed';
      job.completed_at = job.completed_at ?? nowIso();
    }
  }
}

export function allJobs(): RunHistoryJob[] {
  if (!jobs) jobs = generate(600);
  refreshLive();
  return [...liveJobs, ...jobs].sort((a, b) =>
    a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : 0
  );
}
