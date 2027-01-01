import { useSyncExternalStore } from 'react';

import { ApiError } from '~/api/client';
import { signalGenerationApi } from '~/api/signalGeneration';
import { toast } from '~/components/admin/toast';

// Tracks the bulk generation research-api starts when a smart column is
// created or its prompt changes (POST/PATCH /standard-signals and
// /personal-signals return a generation_job_id), AND the row/multi-row/cell
// refreshes triggered from the Accounts table toolbar or a single cell
// (POST /standard-signals|personal-signals/generate, one job per account —
// see trackGroup). Module-level, so a run started from Settings keeps being
// tracked on the Accounts page, and the poll keeps going while the user
// moves around the app.

export interface SignalGenerationJob {
  jobId: string;
  /** Column title as the table shows it (signal_title). */
  title: string;
  /** Display label for messages. */
  label: string;
  /** 'queued' until research-agent picks the job up (status 404). */
  status: 'queued' | 'running';
  total: number;
  completed: number;
  failed: number;
}

/** A row/multi-row/cell refresh — one or more job ids (one per account)
 * tracked together as a single progress unit, since the caller selected a
 * bounded set of accounts rather than "every account". Unlike a per-title
 * SignalGenerationJob, a group never replaces another in-flight job for the
 * same title — a cell/row refresh must coexist with a concurrent whole-
 * column admin-triggered run without either clobbering the other. */
/** Wording for one refresh group (cell, row or column refresh) — omit it
 * for the generic "Refreshing signals" / "“label” refreshed" copy. */
export interface SignalGenerationGroupCopy {
  /** Banner text while it runs, e.g. "Refreshing “M&A” for Rotech". */
  running: string;
  /** Success toast once every job is done, e.g. "“M&A” refreshed for Rotech". */
  done: string;
}

/** Which table cells a refresh group regenerates — null on a side means
 * "all" (e.g. a column refresh covers every account). Lets the table keep
 * those cells in a refreshing state until the run ends, even after leaving
 * and returning to the page. */
export interface SignalGenerationGroupScope {
  accountIds: readonly string[] | null;
  /** Raw signal titles (the table's column keys). */
  titles: readonly string[] | null;
}

export interface SignalGenerationGroupOptions {
  copy?: SignalGenerationGroupCopy;
  scope?: SignalGenerationGroupScope;
}

export interface SignalGenerationGroup {
  groupId: string;
  label: string;
  /** Banner text while it runs (the group's copy, or a generic default). */
  running: string;
  /** The cells it covers; null when not tied to specific cells. */
  scope: SignalGenerationGroupScope | null;
  status: 'queued' | 'running';
  total: number;
  completed: number;
  failed: number;
}

export interface SignalGenerationSnapshot {
  jobs: readonly SignalGenerationJob[];
  groups: readonly SignalGenerationGroup[];
  /**
   * Bumped whenever some accounts finish (or a job/group ends) — new
   * results are in, so the Accounts table reloads its signals.
   */
  progress: number;
}

export const POLL_MS = 5_000;
/** The job is enqueued but no account run exists yet (404) for this long: stop. */
export const QUEUED_GIVE_UP_MS = 2 * 60_000;
/** Consecutive failed polls (other than 404) before giving up. */
export const MAX_POLL_ERRORS = 5;
/** Never poll one job longer than this. */
export const MAX_TRACK_MS = 60 * 60_000;

interface JobPollState {
  status: 'queued' | 'running';
  total: number;
  completed: number;
  failed: number;
  startedAt: number;
  errors: number;
}

interface Entry extends SignalGenerationJob, JobPollState {}

/** One member job of a group — terminal states are tracked per-job so the
 * group can tell when every member is done, but only the group as a whole
 * toasts (not each account's job individually). */
interface GroupJob extends JobPollState {
  jobId: string;
  terminal: 'completed' | 'failed' | 'lost' | null;
}

interface GroupEntry {
  groupId: string;
  label: string;
  copy: SignalGenerationGroupCopy | null;
  scope: SignalGenerationGroupScope | null;
  jobs: GroupJob[];
}

let entries: Entry[] = [];
let groupEntries: GroupEntry[] = [];
let snapshot: SignalGenerationSnapshot = { jobs: [], groups: [], progress: 0 };
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setTimeout> | null = null;

function groupSnapshot(group: GroupEntry): SignalGenerationGroup {
  const total = group.jobs.reduce((n, j) => n + j.total, 0);
  const completed = group.jobs.reduce((n, j) => n + j.completed, 0);
  const failed = group.jobs.reduce((n, j) => n + j.failed, 0);
  // A job's status flips to 'running' the moment it gets its first
  // successful poll (even one that's immediately terminal) — see pollJob —
  // so "every job still queued" means none has reported in yet at all.
  const status = group.jobs.every((j) => j.status === 'queued')
    ? 'queued'
    : 'running';
  return {
    groupId: group.groupId,
    label: group.label,
    running: group.copy?.running ?? 'Refreshing signals',
    scope: group.scope,
    status,
    total,
    completed,
    failed,
  };
}

function publish(progressed: boolean) {
  snapshot = {
    jobs: entries.map(
      ({ jobId, title, label, status, total, completed, failed }) => ({
        jobId,
        title,
        label,
        status,
        total,
        completed,
        failed,
      })
    ),
    groups: groupEntries.map(groupSnapshot),
    progress: snapshot.progress + (progressed ? 1 : 0),
  };
  listeners.forEach((l) => l());
}

function schedule() {
  if (timer !== null || (entries.length === 0 && groupEntries.length === 0)) {
    return;
  }
  timer = setTimeout(() => {
    timer = null;
    void pollAll();
  }, POLL_MS);
}

function finish(entry: Entry, outcome: 'completed' | 'failed' | 'lost') {
  entries = entries.filter((e) => e !== entry);
  const name = `“${entry.label}”`;
  if (outcome === 'completed') {
    toast.success(`${name} is ready`, {
      description: `Results generated for ${entry.total} ${
        entry.total === 1 ? 'account' : 'accounts'
      }.`,
    });
  } else if (outcome === 'failed') {
    toast.warning(`${name} finished with errors`, {
      description: `Generated for ${entry.completed} of ${entry.total} accounts; ${entry.failed} failed and will be retried on the next scheduled run.`,
    });
  } else {
    toast.info(`Stopped tracking ${name}`, {
      description:
        'Results still fill in on the Accounts table as each account is generated.',
    });
  }
}

function finishGroup(group: GroupEntry) {
  groupEntries = groupEntries.filter((g) => g !== group);
  const name = `“${group.label}”`;
  const anyFailedOrLost = group.jobs.some((j) => j.terminal !== 'completed');
  const completedCount = group.jobs.filter(
    (j) => j.terminal === 'completed'
  ).length;
  if (!anyFailedOrLost) {
    toast.success(group.copy?.done ?? `${name} refreshed`, {
      description: `Signals refreshed for ${group.jobs.length} ${
        group.jobs.length === 1 ? 'account' : 'accounts'
      }.`,
    });
  } else {
    toast.warning(`${name} finished with errors`, {
      description: `Refreshed ${completedCount} of ${group.jobs.length} accounts; the rest will be retried on the next scheduled run.`,
    });
  }
}

/** Shared status-poll + state mutation for one job, regardless of whether
 * it's a standalone per-title Entry or one GroupJob inside a group — both
 * carry the same JobPollState shape. Returns the terminal outcome if the
 * job just finished (or should be given up on), else null (still running/
 * queued, nothing to report yet this tick). */
async function pollJob(
  jobId: string,
  state: JobPollState
): Promise<{
  progressed: boolean;
  terminal: 'completed' | 'failed' | 'lost' | null;
}> {
  const now = Date.now();
  if (now - state.startedAt > MAX_TRACK_MS) {
    return { progressed: false, terminal: 'lost' };
  }
  try {
    const s = await signalGenerationApi.status(jobId);
    state.errors = 0;
    const progressed =
      s.completed + s.failed !== state.completed + state.failed;
    state.status = 'running';
    state.total = s.total;
    state.completed = s.completed;
    state.failed = s.failed;
    if (s.status !== 'running') {
      return { progressed, terminal: s.status };
    }
    return { progressed, terminal: null };
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) {
      if (
        state.status === 'queued' &&
        now - state.startedAt > QUEUED_GIVE_UP_MS
      ) {
        return { progressed: false, terminal: 'lost' };
      }
      return { progressed: false, terminal: null };
    }
    state.errors += 1;
    if (state.errors >= MAX_POLL_ERRORS) {
      return { progressed: false, terminal: 'lost' };
    }
    return { progressed: false, terminal: null };
  }
}

async function pollEntry(entry: Entry): Promise<boolean> {
  const { progressed, terminal } = await pollJob(entry.jobId, entry);
  if (!entries.includes(entry)) return false; // dropped mid-flight
  if (terminal) {
    finish(entry, terminal);
    return true;
  }
  return progressed;
}

async function pollGroup(group: GroupEntry): Promise<boolean> {
  const results = await Promise.all(
    group.jobs
      .filter((j) => j.terminal === null)
      .map(async (j) => {
        const { progressed, terminal } = await pollJob(j.jobId, j);
        if (terminal) j.terminal = terminal;
        return progressed;
      })
  );
  if (!groupEntries.includes(group)) return false; // dropped mid-flight
  if (group.jobs.every((j) => j.terminal !== null)) {
    finishGroup(group);
    return true;
  }
  return results.some(Boolean);
}

async function pollAll() {
  const results = await Promise.all([
    ...entries.map(pollEntry),
    ...groupEntries.map(pollGroup),
  ]);
  publish(results.some(Boolean));
  schedule();
}

export const signalGenerationTracker = {
  /**
   * Starts tracking a generation run. A newer run for the same column
   * replaces the older one (its results are being overwritten anyway).
   */
  track(jobId: string, title: string, label = title) {
    if (!jobId || entries.some((e) => e.jobId === jobId)) return;
    entries = [
      ...entries.filter((e) => e.title !== title),
      {
        jobId,
        title,
        label,
        status: 'queued',
        total: 0,
        completed: 0,
        failed: 0,
        startedAt: Date.now(),
        errors: 0,
      },
    ];
    publish(false);
    schedule();
  },

  /**
   * Starts tracking a row/multi-row/cell refresh as one combined group —
   * never replaces or is replaced by a per-title track() run, so a cell
   * refresh and a concurrent whole-column admin edit for the same signal
   * poll independently. Returns the new group's id (unused by callers
   * today, but handy for tests / a future per-group dismiss).
   */
  trackGroup(
    jobIds: readonly string[],
    label: string,
    groupId: string = crypto.randomUUID(),
    options: SignalGenerationGroupOptions = {}
  ): string {
    const ids = jobIds.filter(Boolean);
    if (ids.length === 0) return groupId;
    const startedAt = Date.now();
    groupEntries = [
      ...groupEntries,
      {
        groupId,
        label,
        copy: options.copy ?? null,
        scope: options.scope ?? null,
        jobs: ids.map((jobId) => ({
          jobId,
          status: 'queued',
          total: 0,
          completed: 0,
          failed: 0,
          startedAt,
          errors: 0,
          terminal: null,
        })),
      },
    ];
    publish(false);
    schedule();
    return groupId;
  },

  /** Stops watching a group without waiting for it to finish — the
   * refresh itself isn't cancelled server-side, just no longer polled/
   * toasted here. */
  dismissGroup(groupId: string) {
    const before = groupEntries.length;
    groupEntries = groupEntries.filter((g) => g.groupId !== groupId);
    if (groupEntries.length !== before) publish(false);
  },

  getSnapshot: (): SignalGenerationSnapshot => snapshot,

  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },

  /** Tests only. */
  reset() {
    if (timer !== null) clearTimeout(timer);
    timer = null;
    entries = [];
    groupEntries = [];
    snapshot = { jobs: [], groups: [], progress: 0 };
    listeners.clear();
  },
};

/** Generation runs in progress, re-rendering as they advance. */
export function useSignalGeneration(): SignalGenerationSnapshot {
  return useSyncExternalStore(
    signalGenerationTracker.subscribe,
    signalGenerationTracker.getSnapshot
  );
}
