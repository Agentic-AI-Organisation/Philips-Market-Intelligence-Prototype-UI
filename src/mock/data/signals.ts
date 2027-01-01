/**
 * Smart-column ("account signal") state: the admin-managed standard catalog,
 * each user's standard-column preferences, personal columns, notification
 * subscriptions, and the per-account signal_output text for each column.
 *
 * Outputs are derived from the account profile, so a signal cell, the
 * research output and the chat all agree. A column whose prompt changes (or
 * a brand-new column) has empty output for ~8 s — the mock's stand-in for
 * "filled by the next generation run".
 */

import type { StandardSignal } from '~/api/standardSignalsMapping';

import { hash, intBetween } from '../util';
import { ACCOUNTS, profileFor, type AccountProfile, type DatedFact } from './accounts';

export const GENERATION_DELAY_MS = 8000;

// ---------------------------------------------------------------------------
// Standard catalog
// ---------------------------------------------------------------------------

interface CatalogRow extends StandardSignal {
  /** Output is empty until this time (ms); 0 = always available. */
  ready_at: number;
}

const SEED_TIME = '2026-06-01T09:00:00Z';

const CATALOG_SEED: [string, string, boolean][] = [
  ['C-Suite Change', 'Identify recent executive appointments or departures at this account (CEO, CMO, CIO, CNO, CFO, COO) and what they imply for purchasing priorities.', true],
  ['New Acquisition', 'Identify recent acquisitions, mergers or affiliations involving this account and the implications for vendor standardization.', true],
  ['New Construction Site', 'Identify new facilities, expansions or construction projects announced by this account, with budget and timing where available.', true],
  ['Tenders & RFPs', 'Identify open or recently awarded tenders, RFPs or procurement notices for medical equipment, imaging, monitoring or health IT.', true],
  ['Technology Partnership', 'Identify new technology, vendor or digital-health partnerships announced by this account.', true],
  ['Leadership Changes', 'Identify board-level or department-head changes below the C-suite that affect clinical or IT decision-making.', false],
];

export const catalog: CatalogRow[] = CATALOG_SEED.map(([title, prompt, active], i) => ({
  id: i + 1,
  signal_title: title,
  signal_prompt: prompt,
  default_column_order: i + 1,
  is_active: active,
  created_at: SEED_TIME,
  updated_at: SEED_TIME,
  ready_at: 0,
}));

let nextCatalogId = catalog.length + 1;
export function nextStandardId(): number {
  return nextCatalogId++;
}

export function publicCatalogRow(row: CatalogRow): StandardSignal {
  const { ready_at: _ready, ...rest } = row;
  void _ready;
  return rest;
}

// ---------------------------------------------------------------------------
// Per-user standard preferences (single prototype user)
// ---------------------------------------------------------------------------

export interface StandardPref {
  column_order: number;
  is_visible: boolean;
  updated_at: string;
}

/** standard_column_id -> pref. Seeded visible for every active entry. */
export const standardPrefs = new Map<number, StandardPref>(
  catalog
    .filter((c) => c.is_active)
    .map((c) => [c.id, { column_order: c.default_column_order, is_visible: true, updated_at: SEED_TIME }])
);

// ---------------------------------------------------------------------------
// Personal columns
// ---------------------------------------------------------------------------

/** Row ids for a personal column are `column.id * ROW_ID_STRIDE + accountIndex + 1`. */
export const ROW_ID_STRIDE = 100_000;

export interface PersonalColumn {
  id: number;
  signal_title: string;
  signal_prompt: string;
  column_order: number;
  created_at: string;
  updated_at: string;
  ready_at: number;
  subscribed: boolean;
  /** Shown in "All accounts" (PUT /personal-signals/{group}/preference). A
   * column created inside a saved view starts hidden there. */
  is_visible: boolean;
}

export const personalColumns: PersonalColumn[] = [
  {
    id: 1,
    signal_title: 'Competitor Watch',
    signal_prompt: 'Identify any recent purchases, renewals or pilots of imaging, monitoring or informatics products from Philips competitors (GE HealthCare, Siemens Healthineers, Canon) at this account.',
    column_order: 7,
    created_at: '2026-10-02T10:15:00Z',
    updated_at: '2026-10-02T10:15:00Z',
    ready_at: 0,
    subscribed: true,
    is_visible: true,
  },
  {
    id: 2,
    signal_title: 'Imaging Fleet Refresh',
    signal_prompt: 'Find evidence that this account is planning to replace or expand CT, MR or ultrasound equipment in the next 18 months (capital plans, board minutes, tenders).',
    column_order: 8,
    created_at: '2026-10-19T14:40:00Z',
    updated_at: '2026-10-19T14:40:00Z',
    ready_at: 0,
    subscribed: false,
    is_visible: true,
  },
];

let nextPersonalId = 3;
export function nextPersonalColumnId(): number {
  return nextPersonalId++;
}

export function personalColumnForRowId(rowId: number): PersonalColumn | undefined {
  if (!Number.isInteger(rowId) || rowId <= 0) return undefined;
  const columnId = Math.floor(rowId / ROW_ID_STRIDE);
  return personalColumns.find((c) => c.id === columnId);
}

/** The column's signal_group_id is its own id. */
export function personalColumnForGroupId(groupId: number): PersonalColumn | undefined {
  return personalColumns.find((c) => c.id === groupId);
}

/** research-api takes a row id on PATCH/DELETE and a group id on
 * /preference; the mock accepts either (a group id is below the stride). */
export function personalColumnForAnyId(id: number): PersonalColumn | undefined {
  if (!Number.isInteger(id) || id <= 0) return undefined;
  return id < ROW_ID_STRIDE ? personalColumnForGroupId(id) : personalColumnForRowId(id);
}

// ---------------------------------------------------------------------------
// Generation jobs (GET /signal-generation/{job_id}/status)
// ---------------------------------------------------------------------------

interface GenerationJob {
  startedAt: number;
  readyAt: number;
  total: number;
}

const jobs = new Map<string, GenerationJob>();

/** Registers a job that finishes at readyAt, counting `total` account runs. */
export function startJob(jobId: string, total: number, readyAt: number): string {
  jobs.set(jobId, { startedAt: Date.now(), readyAt, total: Math.max(1, total) });
  return jobId;
}

/** Progress grows linearly until readyAt; null for an unknown job. */
export function jobStatus(jobId: string) {
  const job = jobs.get(jobId);
  if (!job) return null;
  const now = Date.now();
  if (now >= job.readyAt) {
    return { status: 'completed' as const, total: job.total, completed: job.total, failed: 0 };
  }
  const span = Math.max(1, job.readyAt - job.startedAt);
  const done = Math.floor((job.total * (now - job.startedAt)) / span);
  return {
    status: 'running' as const,
    total: job.total,
    completed: Math.min(job.total - 1, Math.max(0, done)),
    failed: 0,
  };
}

// ---------------------------------------------------------------------------
// On-demand cell refresh (POST /standard-signals|personal-signals/generate)
// ---------------------------------------------------------------------------

/** `${'s'|'p'}:${columnId}:${accountId}` -> when its refresh lands (ms). */
const cellRefreshAt = new Map<string, number>();

export function markCellRefresh(
  kind: 's' | 'p',
  columnId: number,
  accountId: string,
  at: number
): void {
  cellRefreshAt.set(`${kind}:${columnId}:${accountId}`, at);
}

export function cellRefreshFor(kind: 's' | 'p', columnId: number, accountId: string): number {
  return cellRefreshAt.get(`${kind}:${columnId}:${accountId}`) ?? 0;
}

// ---------------------------------------------------------------------------
// Notification subscriptions for standard titles (by catalog id)
// ---------------------------------------------------------------------------

export const standardSubscriptions = new Map<number, boolean>([
  [1, true],
  [2, true],
]);

// ---------------------------------------------------------------------------
// Output text
// ---------------------------------------------------------------------------

const DAY_MS = 86_400_000;

export function factFor(p: AccountProfile, title: string): DatedFact | undefined {
  switch (title) {
    case 'C-Suite Change':
      return p.leadership[0];
    case 'New Acquisition':
      return p.acquisitions[0];
    case 'New Construction Site':
      return p.construction[0];
    case 'Tenders & RFPs':
      return p.tenders[0];
    case 'Technology Partnership':
      return p.partnerships[0];
    case 'Leadership Changes':
      return p.leadership[1] ?? p.leadership[0];
    default:
      return undefined;
  }
}

function sentence(fact: DatedFact): string {
  const t = fact.title.replace(/\.$/, '');
  return `${t}. ${fact.details}`;
}

const COMPETITORS = ['GE HealthCare', 'Siemens Healthineers', 'Canon Medical'];
const MODALITIES = ['CT', 'MR', 'ultrasound', 'patient monitoring', 'interventional X-ray'];

/** Text for a column whose title has no fact mapping (custom/new columns). */
function genericOutput(p: AccountProfile, title: string, prompt: string): string | null {
  const seed = `${p.account_id}:${title}`;
  // Roughly a third of accounts have nothing to report for a custom column.
  if (hash(seed) % 3 === 0) return null;
  const lower = `${title} ${prompt}`.toLowerCase();
  if (lower.includes('competitor')) {
    const c = COMPETITORS[hash(seed) % COMPETITORS.length];
    const m = MODALITIES[hash(`${seed}:m`) % MODALITIES.length];
    const article = /^[aeiou]/i.test(m) ? 'an' : 'a';
    return `${p.short} renewed ${article} ${m} service agreement with ${c} covering its main campus; the contract runs through 2028, limiting near-term displacement but opening a conversation on adjacent modalities.`;
  }
  if (lower.includes('imaging') || lower.includes('fleet') || lower.includes('equipment')) {
    const m = MODALITIES[hash(`${seed}:m`) % 3];
    return `${p.short}'s FY2027 capital plan earmarks funds to replace ${intBetween(2, 9, `${seed}:n`)} ${m} systems older than eight years, with vendor evaluations expected in the next two quarters.`;
  }
  const fact = p.strategy[0] ?? p.partnerships[0];
  return fact
    ? `Relevant to “${title}”: ${sentence(fact)}`
    : `No specific findings for “${title}” at ${p.short} in the last 12 months.`;
}

export interface SignalCell {
  output: string | null;
  updated_at: string;
  /** Citation url -> source category, for cited outputs. */
  citation_sources?: Record<string, string>;
}

/** signal_output + timestamp for one (account, column). */
export function signalCell(
  accountId: string,
  title: string,
  prompt: string,
  readyAt: number,
  /** A landed on-demand refresh bumps updated_at (the text stays). */
  refreshedAt = 0
): SignalCell {
  const p = profileFor(accountId);
  const now = Date.now();
  if (readyAt > now) {
    return { output: null, updated_at: new Date(readyAt - GENERATION_DELAY_MS).toISOString() };
  }
  const seedDays = intBetween(1, 30, `${accountId}:${title}:upd`);
  const seeded = Date.UTC(2026, 10, 24) - seedDays * DAY_MS;
  const updated = Math.max(seeded, readyAt, refreshedAt <= now ? refreshedAt : 0);
  const updated_at = new Date(updated).toISOString();
  if (!p) return { output: null, updated_at };
  const fact = factFor(p, title);
  if (fact) {
    // Generated accounts don't report every standard signal.
    if (!p.named && hash(`${accountId}:${title}:has`) % 3 === 0) {
      return { output: null, updated_at };
    }
    // Cited like research-agent's output: [n](url) plus its source category.
    return {
      output: `${sentence(fact)} [1](${fact.url})`,
      updated_at,
      citation_sources: { [fact.url]: `External research: ${fact.source}` },
    };
  }
  return { output: genericOutput(p, title, prompt), updated_at };
}

export function allAccountIds(): string[] {
  return ACCOUNTS.map((a) => a.account_id);
}
