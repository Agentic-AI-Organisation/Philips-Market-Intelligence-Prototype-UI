/**
 * Research areas, model configs, per-(account, area) research output and
 * executive summaries, and the run-state machine behind
 * POST /accounts/{id}/research/{area} + its /status poll.
 *
 * Output and summaries are built on demand from the account's profile (see
 * accounts.ts), so all ~2,100 accounts have content without seeding 8,000
 * blobs up front.
 */

import type {
  ActiveSignal,
  GroupOutputEntry,
  GroupSummaryEntry,
  ResearchGroup,
  RunState,
} from '~/api/client';
import type { ResearchAreaModelConfig } from '~/api/scheduling';

import { hash, intBetween } from '../util';
import { profileFor, type AccountProfile, type DatedFact } from './accounts';

export const RESEARCH_AREAS: ResearchGroup[] = [
  { research_group_id: 'RG_001', name: 'news_signals' },
  { research_group_id: 'RG_002', name: 'organizational_profile' },
  { research_group_id: 'RG_003', name: 'growth_and_corporate_events' },
  { research_group_id: 'RG_004', name: 'vendor_regulatory_and_clinical_context' },
];

export function findArea(areaId: string): ResearchGroup | undefined {
  return RESEARCH_AREAS.find((a) => a.research_group_id === areaId);
}

export const MODEL_CONFIGS: ResearchAreaModelConfig[] = [
  { research_group_id: 'RG_001', name: 'news_signals', model: 'gpt-5.4', effort: 'high', updated_at: '2026-09-20T00:00:00Z' },
  { research_group_id: 'RG_002', name: 'organizational_profile', model: 'gpt-5.5', effort: 'medium', updated_at: '2026-09-12T08:30:00Z' },
  { research_group_id: 'RG_003', name: 'growth_and_corporate_events', model: 'gpt-5.4', effort: 'medium', updated_at: '2026-09-02T14:10:00Z' },
  { research_group_id: 'RG_004', name: 'vendor_regulatory_and_clinical_context', model: 'gpt-5.2', effort: 'low', updated_at: '2026-08-28T09:45:00Z' },
];

// ---------------------------------------------------------------------------
// Findings
// ---------------------------------------------------------------------------

export interface Citation {
  source: string;
  url: string;
  date: string;
}

export interface Finding {
  title: string;
  details: string;
  recency: string;
  citations: Citation[];
}

const REFERENCE_NOW = Date.UTC(2026, 10, 25);

function recencyOf(date: string): string {
  const t = Date.parse(date);
  if (Number.isNaN(t)) return 'unknown';
  const months = (REFERENCE_NOW - t) / (30 * 86_400_000);
  if (months <= 6) return 'within_6_months';
  if (months <= 12) return 'within_12_months';
  return 'within_24_months';
}

function finding(fact: DatedFact): Finding {
  return {
    title: fact.title,
    details: fact.details,
    recency: recencyOf(fact.date),
    citations: [{ source: fact.source, url: fact.url, date: fact.date }],
  };
}

function websiteCitation(p: AccountProfile, path: string, label: string, date: string): Citation {
  return {
    source: `${p.name} — ${label}`,
    url: `${p.website ?? 'https://example.org'}${path}`,
    date,
  };
}

function fmt(n: number): string {
  return n.toLocaleString('en-US');
}

/** One sub-topic: its slug, the facts behind it, and how to render them. */
export interface TopicFacts {
  topic: string;
  facts: DatedFact[];
}

/** The facts each research area is made of — shared by output, summary and chat. */
export function areaTopics(p: AccountProfile, areaId: string): TopicFacts[] {
  const overviewDate = p.strategy[0]?.date ?? '2026-01-15';
  switch (areaId) {
    case 'RG_001':
      return [
        { topic: 'leadership_changes', facts: p.leadership },
        { topic: 'awards_recognitions', facts: p.awards },
        { topic: 'procurement_and_tenders', facts: p.tenders },
      ];
    case 'RG_002':
      return [
        {
          topic: 'hospital_overview',
          facts: [
            {
              title: `${p.name} corporate profile`,
              details: p.overview,
              date: overviewDate,
              source: `${p.name} — About us`,
              url: `${p.website ?? 'https://example.org'}/about`,
            },
          ],
        },
        {
          topic: 'organizational_footprint',
          facts: [
            {
              title: `${fmt(p.hospitals)} hospital${p.hospitals === 1 ? '' : 's'}, ${fmt(p.beds)} licensed beds`,
              details: `${p.name} operates ${fmt(p.hospitals)} hospital${p.hospitals === 1 ? '' : 's'} with a combined ${fmt(p.beds)} licensed beds across ${p.footprint}.`,
              date: overviewDate,
              source: `${p.name} — Facts & figures`,
              url: `${p.website ?? 'https://example.org'}/about/facts`,
            },
            {
              title: `~${fmt(p.ambulatorySites)} ambulatory and outpatient sites`,
              details: `Ambulatory network includes outpatient clinics, imaging centers, urgent care and surgery centers.`,
              date: overviewDate,
              source: `${p.name} — Locations`,
              url: `${p.website ?? 'https://example.org'}/locations`,
            },
            {
              title: `Workforce of approximately ${fmt(p.workforce)}`,
              details: `${p.short} employs roughly ${fmt(p.workforce)} people, including physicians, nurses and support staff.`,
              date: overviewDate,
              source: `${p.name} — Careers`,
              url: `${p.website ?? 'https://example.org'}/careers`,
            },
          ],
        },
        {
          topic: 'financial_profile',
          facts: [
            {
              title: `Annual operating revenue of ${p.revenue}`,
              details: `Most recent fiscal-year operating revenue reported at ${p.revenue}.`,
              date: overviewDate,
              source: `${p.name} — Annual report`,
              url: `${p.website ?? 'https://example.org'}/annual-report`,
            },
          ],
        },
      ];
    case 'RG_003':
      return [
        { topic: 'mergers_acquisitions', facts: p.acquisitions },
        { topic: 'capital_projects', facts: p.construction },
        { topic: 'strategy_transformation_themes', facts: p.strategy },
        { topic: 'partnerships_alliances', facts: p.partnerships },
      ];
    case 'RG_004':
      return [
        {
          topic: 'technology_vendor_landscape',
          facts: [
            {
              title: `EHR: ${p.ehr}`,
              details: `${p.short}'s electronic health record platform is ${p.ehr}.`,
              date: p.vendors[0]?.date ?? overviewDate,
              source: 'KLAS Research',
              url: 'https://klasresearch.com/',
            },
            ...p.vendors,
          ],
        },
        { topic: 'regulatory_and_accreditation', facts: p.regulatory },
        {
          topic: 'clinical_service_lines',
          facts: p.serviceLines.map((line) => ({
            title: line,
            details: `${line} is a flagship service line for ${p.short}, with dedicated programs across its main campuses.`,
            date: overviewDate,
            source: `${p.name} — Services`,
            url: `${p.website ?? 'https://example.org'}/services`,
          })),
        },
      ];
    default:
      return [];
  }
}

function buildData(p: AccountProfile, areaId: string): Record<string, unknown> {
  const data: Record<string, unknown> = {};
  for (const { topic, facts } of areaTopics(p, areaId)) {
    if (topic === 'hospital_overview' && facts[0]) {
      // Single-object topic (not an array) — exercises the renderer's
      // object branch like the real output does.
      data[topic] = finding(facts[0]);
    } else {
      data[topic] = facts.map(finding);
    }
  }
  if (areaId === 'RG_002') {
    data.sources = [websiteCitation(p, '/about', 'About us', p.strategy[0]?.date ?? '2026-01-15')];
  }
  return data;
}

// ---------------------------------------------------------------------------
// Summaries
// ---------------------------------------------------------------------------

function monthYear(date: string): string {
  const t = Date.parse(date);
  if (Number.isNaN(t)) return date;
  return new Date(t).toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });
}

function summaryText(p: AccountProfile, areaId: string): string {
  switch (areaId) {
    case 'RG_001': {
      const parts: string[] = [];
      if (p.leadership[0]) parts.push(`The headline leadership development is “${p.leadership[0].title}” (${monthYear(p.leadership[0].date)}), which may reset near-term purchasing priorities.`);
      if (p.awards[0]) parts.push(`Recognition: ${p.awards[0].title}.`);
      if (p.tenders[0]) parts.push(`On procurement — ${p.tenders[0].title}: ${p.tenders[0].details}`);
      return parts.join(' ');
    }
    case 'RG_002':
      return `${p.overview} ${p.short} runs ${fmt(p.hospitals)} hospital${p.hospitals === 1 ? '' : 's'} (${fmt(p.beds)} beds) and ~${fmt(p.ambulatorySites)} ambulatory sites, employs about ${fmt(p.workforce)} people and reports operating revenue of ${p.revenue}.`;
    case 'RG_003': {
      const parts: string[] = [];
      if (p.strategy[0]) parts.push(`Strategic focus: ${p.strategy[0].title}.`);
      if (p.acquisitions[0]) parts.push(`Corporate activity — ${p.acquisitions[0].title} (${monthYear(p.acquisitions[0].date)}).`);
      if (p.construction[0]) parts.push(`Capital spending — ${p.construction[0].title} — is a near-term equipment and infrastructure opportunity.`);
      if (p.partnerships[0]) parts.push(`Partnerships: ${p.partnerships[0].title}, pointing to continued digital investment.`);
      return parts.join(' ');
    }
    case 'RG_004': {
      const parts = [`${p.short} runs ${p.ehr} as its core clinical platform.`];
      if (p.vendors[0]) parts.push(`${p.vendors[0].title}: ${p.vendors[0].details}`);
      if (p.regulatory[0]) parts.push(`Regulatory context: ${p.regulatory[0].title}.`);
      parts.push(`Flagship service lines include ${p.serviceLines.slice(0, 3).join(', ')}.`);
      return parts.join(' ');
    }
    default:
      return '';
  }
}

function activeSignals(p: AccountProfile, areaId: string): ActiveSignal[] {
  const all = areaTopics(p, areaId).flatMap(({ topic, facts }) =>
    facts.map((fact) => ({ text: fact.title, date: fact.date, topic }))
  );
  // Most recent first, at most one per topic first pass, max 4.
  all.sort((a, b) => (a.date < b.date ? 1 : -1));
  const seen = new Set<string>();
  const picked: ActiveSignal[] = [];
  for (const s of all) {
    if (seen.has(s.topic)) continue;
    seen.add(s.topic);
    picked.push(s);
  }
  return picked.slice(0, 4);
}

// ---------------------------------------------------------------------------
// Run state + output availability
// ---------------------------------------------------------------------------

type InternalStatus = 'running' | 'success' | 'error';

interface RunRecord {
  run_id: string;
  status: InternalStatus;
  started_at: string;
  completed_at: string | null;
  finish_at: number;
  /** Generation that produced the current output (bumped by each run). */
  generated_at: string | null;
  job_id: string | null;
}

const runs = new Map<string, RunRecord>();

function key(accountId: string, areaId: string) {
  return `${accountId}::${areaId}`;
}

/** Generated accounts in every 4th bucket start without growth/vendor output. */
function initiallyEmpty(accountId: string, areaId: string, p: AccountProfile): boolean {
  if (p.named) return false;
  return (areaId === 'RG_003' || areaId === 'RG_004') && hash(accountId) % 4 === 0;
}

function seededGeneratedAt(accountId: string, areaId: string, p: AccountProfile): string {
  const hoursAgo = p.named
    ? intBetween(6, 6 * 24, `${accountId}:${areaId}:gen`)
    : intBetween(24, 40 * 24, `${accountId}:${areaId}:gen`);
  const t = Date.now() - hoursAgo * 3_600_000;
  // Round to the minute so repeated reads in one session agree.
  return new Date(Math.floor(t / 60_000) * 60_000).toISOString();
}

/** Called after a run finishes so run history can mirror it. */
type RunListener = (run: RunRecord, accountId: string, areaId: string) => void;
let onRunFinished: RunListener | null = null;
export function setRunFinishedListener(listener: RunListener) {
  onRunFinished = listener;
}

function resolve(accountId: string, areaId: string): RunRecord | undefined {
  const k = key(accountId, areaId);
  let run = runs.get(k);
  if (!run) {
    const p = profileFor(accountId);
    if (!p || initiallyEmpty(accountId, areaId, p)) return undefined;
    const generatedAt = seededGeneratedAt(accountId, areaId, p);
    run = {
      run_id: `seed-${hash(k).toString(16)}`,
      status: 'success',
      started_at: new Date(Date.parse(generatedAt) - 4 * 60_000).toISOString(),
      completed_at: generatedAt,
      finish_at: Date.parse(generatedAt),
      generated_at: generatedAt,
      job_id: null,
    };
    runs.set(k, run);
    return run;
  }
  if (run.status === 'running' && Date.now() >= run.finish_at) {
    run.status = 'success';
    run.completed_at = new Date(run.finish_at).toISOString();
    run.generated_at = run.completed_at;
    onRunFinished?.(run, accountId, areaId);
  }
  return run;
}

export function getRunState(accountId: string, areaId: string): RunState {
  const run = resolve(accountId, areaId);
  if (!run) return { last_run_timestamp: null, last_run_status: null };
  return {
    // research-api reports the latest audit row's completed_at — null
    // while a run is in flight.
    last_run_timestamp: run.status === 'running' ? null : run.completed_at,
    last_run_status: run.status,
  };
}

export function getOutput(accountId: string, areaId: string): GroupOutputEntry | null {
  const run = resolve(accountId, areaId);
  const p = profileFor(accountId);
  if (!run || !run.generated_at || !p) return null;
  return { data: buildData(p, areaId), generated_at: run.generated_at };
}

export function getSummary(accountId: string, areaId: string): GroupSummaryEntry | null {
  const run = resolve(accountId, areaId);
  const p = profileFor(accountId);
  if (!run || !run.generated_at || !p) return null;
  return {
    summary: summaryText(p, areaId),
    active_signals: activeSignals(p, areaId),
    generated_at: run.generated_at,
  };
}

export interface TriggerOutcome {
  run_id: string;
  already_running: boolean;
  started: boolean;
}

/** Starts a 6–10 s simulated run, or reports the one already in flight. */
export function triggerRun(accountId: string, areaId: string, runId: string): TriggerOutcome {
  const existing = resolve(accountId, areaId);
  if (existing && existing.status === 'running') {
    return { run_id: existing.run_id, already_running: true, started: false };
  }
  const now = Date.now();
  const durationMs = 6000 + Math.floor(Math.random() * 4000);
  runs.set(key(accountId, areaId), {
    run_id: runId,
    status: 'running',
    started_at: new Date(now).toISOString(),
    completed_at: null,
    finish_at: now + durationMs,
    generated_at: existing?.generated_at ?? null,
    job_id: runId,
  });
  return { run_id: runId, already_running: false, started: true };
}

/** Run state for run-history rows created by on-demand triggers. */
export function peekRun(accountId: string, areaId: string): RunRecord | undefined {
  return resolve(accountId, areaId);
}
