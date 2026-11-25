/**
 * research-api — accounts, research areas/output/summary/trigger/status,
 * quick/system/saved prompts.
 */

import type { ClientSummary } from '~/api/client';
import type { QuickPrompt, SavedPrompt, SystemPrompt } from '~/api/prompts';

import { ACCOUNTS, findAccount } from './data/accounts';
import {
  RESEARCH_AREAS,
  findArea,
  getOutput,
  getRunState,
  getSummary,
  triggerRun,
} from './data/research';
import { recordOnDemandRun } from './runHistory';
import { notFound, reply, route } from './server';
import {
  CURRENT_USER,
  bodyOf,
  nowIso,
  queryInt,
  queryOne,
  requireAdmin,
  trimmedString,
  unprocessable,
  uuid,
} from './util';

// ---------------------------------------------------------------------------
// Health + accounts
// ---------------------------------------------------------------------------

route('research', 'GET', '/health', () => ({ status: 'ok' }));

route(
  'research',
  'GET',
  '/accounts',
  (req) => {
    const limit = queryInt(req, 'limit', 100);
    const offset = Math.max(0, queryInt(req, 'offset', 0));
    if (limit > 500) {
      return reply(422, {
        detail: [
          {
            loc: ['query', 'limit'],
            msg: 'Input should be less than or equal to 500',
            type: 'less_than_equal',
          },
        ],
      });
    }
    const search = queryOne(req, 'search')?.trim().toLowerCase();
    const matched: ClientSummary[] = search
      ? ACCOUNTS.filter((a) => a.hospital_name.toLowerCase().includes(search))
      : ACCOUNTS;
    return {
      items: matched.slice(offset, offset + limit),
      total: matched.length,
      limit,
      offset,
    };
  },
  { delayMs: 150 }
);

route('research', 'GET', '/accounts/:accountId', (req) => {
  const account = findAccount(req.params.accountId);
  return account ?? notFound(`Account ${req.params.accountId} not found`);
});

// No logos in the prototype (every account has has_logo: false).
route('research', 'GET', '/accounts/:accountId/logo', (req) =>
  notFound(`No logo stored for account ${req.params.accountId}`)
);

// ---------------------------------------------------------------------------
// Research areas + per-account research
// ---------------------------------------------------------------------------

route('research', 'GET', '/research-areas', () => RESEARCH_AREAS);

function requirePair(accountId: string, areaId: string) {
  if (!findAccount(accountId)) throw notFound(`Account ${accountId} not found`);
  if (!findArea(areaId)) throw notFound(`Research area ${areaId} not found`);
}

route('research', 'GET', '/accounts/:accountId/research/:areaId/status', (req) => {
  const { accountId, areaId } = req.params;
  requirePair(accountId, areaId);
  return getRunState(accountId, areaId);
});

route(
  'research',
  'GET',
  '/accounts/:accountId/research/:areaId',
  (req) => {
    const { accountId, areaId } = req.params;
    requirePair(accountId, areaId);
    return getOutput(accountId, areaId);
  },
  { delayMs: 400 }
);

route('research', 'GET', '/accounts/:accountId/research/:areaId/summary', (req) => {
  const { accountId, areaId } = req.params;
  requirePair(accountId, areaId);
  return getSummary(accountId, areaId);
});

// Admin-gated on research-api (research.admin_router) — 202 + background run.
route('research', 'POST', '/accounts/:accountId/research/:areaId', (req) => {
  requireAdmin();
  const { accountId, areaId } = req.params;
  requirePair(accountId, areaId);
  const outcome = triggerRun(accountId, areaId, uuid());
  if (outcome.started) recordOnDemandRun(outcome.run_id, accountId, areaId);
  return reply(202, {
    run_id: outcome.run_id,
    status: 'running',
    already_running: outcome.already_running,
  });
});

route('research', 'GET', '/accounts/:accountId/research-titles', (req) => {
  const { accountId } = req.params;
  if (!findAccount(accountId)) return notFound(`Account ${accountId} not found`);
  return {
    account_id: accountId,
    research_areas: RESEARCH_AREAS.map((area) => {
      const output = getOutput(accountId, area.research_group_id);
      const topics = Object.entries(output?.data ?? {})
        .filter(([topic]) => topic !== 'sources')
        .map(([topic, items]) => ({
          topic,
          titles: (Array.isArray(items) ? items : [items])
            .map((i) => (i && typeof i === 'object' ? (i as { title?: string }).title : undefined))
            .filter((t): t is string => typeof t === 'string'),
        }));
      return { research_group_id: area.research_group_id, topics };
    }),
  };
});

// ---------------------------------------------------------------------------
// System prompts (library) + quick prompts
// ---------------------------------------------------------------------------

const MAX_QUICK_PROMPTS = 3;

let nextSystemPromptId = 1;
const systemPrompts: SystemPrompt[] = [
  {
    name: 'Hospital & bed footprint',
    prompt_text:
      "Give me a complete breakdown of this account's hospital footprint for my account-planning notes — total hospital count, licensed bed capacity, how many facilities are general acute care versus specialty, and the number of ambulatory or outpatient sites. Note which states or regions they operate in, and flag anything that's changed materially in the last two years.",
    is_quick_prompt: true,
  },
  {
    name: 'Leadership changes',
    prompt_text:
      'Who has joined or left the C-suite at this account in the last 12 months? For each change, tell me the role, the person, the date, and what it could mean for purchasing priorities in imaging, monitoring and informatics.',
    is_quick_prompt: true,
  },
  {
    name: 'Growth & expansion signals',
    prompt_text:
      "Summarize this account's growth and expansion activity over the last 12 months — new facility openings, acquisitions, moves into new regions or service lines, and any stated plans for the year ahead. I want enough context to tell whether they're in an aggressive growth phase or consolidating.",
    is_quick_prompt: true,
  },
  {
    name: 'Technology & vendor landscape',
    prompt_text:
      'What EHR and major clinical technology platforms does this account run, which vendors are entrenched, and are there any open tenders or upcoming replacement cycles we should know about?',
    is_quick_prompt: false,
  },
  {
    name: 'Pre-call briefing: full snapshot',
    prompt_text:
      "I have a call with this account's leadership next week — give me a one-page pre-call briefing covering their footprint, workforce size, leadership changes, growth activity and the most significant recent news. Keep it skimmable, not a wall of text.",
    is_quick_prompt: false,
  },
].map((seed) => ({
  id: nextSystemPromptId++,
  created_at: '2026-09-15T00:00:00Z',
  updated_at: '2026-09-15T00:00:00Z',
  created_by: CURRENT_USER,
  updated_by: CURRENT_USER,
  ...seed,
}));

function findSystemPrompt(id: string): SystemPrompt {
  const row = systemPrompts.find((p) => p.id === Number(id));
  if (!row) throw notFound(`System prompt ${id} not found`);
  return row;
}

route('research', 'GET', '/quick-prompts', () => ({
  prompts: systemPrompts
    .filter((p) => p.is_quick_prompt)
    .sort((a, b) => a.id - b.id)
    .map<QuickPrompt>(({ id, name, prompt_text }) => ({ id, name, prompt_text })),
}));

// The GET is user-level; every mutation is admin-gated.
route('research', 'GET', '/system-prompts', () => ({
  prompts: [...systemPrompts].sort((a, b) => a.id - b.id),
}));

route('research', 'POST', '/system-prompts', (req) => {
  requireAdmin();
  const body = bodyOf(req);
  const name = trimmedString(body.name);
  const promptText = trimmedString(body.prompt_text);
  if (!name) return unprocessable('name must not be empty', ['body', 'name']);
  if (!promptText) return unprocessable('prompt_text must not be empty', ['body', 'prompt_text']);
  const now = nowIso();
  const row: SystemPrompt = {
    id: nextSystemPromptId++,
    name,
    prompt_text: promptText,
    is_quick_prompt: false,
    created_at: now,
    updated_at: now,
    created_by: CURRENT_USER,
    updated_by: CURRENT_USER,
  };
  systemPrompts.push(row);
  return row;
});

route('research', 'PATCH', '/system-prompts/:id', (req) => {
  requireAdmin();
  const row = findSystemPrompt(req.params.id);
  const body = bodyOf(req);
  const name = trimmedString(body.name);
  const promptText = trimmedString(body.prompt_text);
  if (name !== undefined) {
    if (!name) return unprocessable('name must not be empty', ['body', 'name']);
    row.name = name;
  }
  if (promptText !== undefined) {
    if (!promptText) return unprocessable('prompt_text must not be empty', ['body', 'prompt_text']);
    row.prompt_text = promptText;
  }
  row.updated_at = nowIso();
  row.updated_by = CURRENT_USER;
  return row;
});

route('research', 'DELETE', '/system-prompts/:id', (req) => {
  requireAdmin();
  const row = findSystemPrompt(req.params.id);
  systemPrompts.splice(systemPrompts.indexOf(row), 1);
  return reply(204, null);
});

route('research', 'PATCH', '/system-prompts/:id/quick-prompt', (req) => {
  requireAdmin();
  const row = findSystemPrompt(req.params.id);
  const enabled = bodyOf(req).enabled === true;
  if (enabled && !row.is_quick_prompt) {
    const active = systemPrompts.filter((p) => p.is_quick_prompt).length;
    if (active >= MAX_QUICK_PROMPTS) {
      return reply(409, {
        detail: `Only ${MAX_QUICK_PROMPTS} quick prompts can be active at once — turn one off first.`,
      });
    }
  }
  row.is_quick_prompt = enabled;
  row.updated_at = nowIso();
  row.updated_by = CURRENT_USER;
  return row;
});

// ---------------------------------------------------------------------------
// Saved prompts (per user — the prototype has one user)
// ---------------------------------------------------------------------------

const MAX_SAVED_PROMPTS = 50;
let nextSavedPromptId = 1;
const savedPrompts: SavedPrompt[] = [
  {
    id: nextSavedPromptId++,
    user_id: CURRENT_USER,
    name: 'Guidance + growth read for QBR prep',
    prompt_text:
      "Summarize this account's latest financial guidance in a tight paragraph, and tell me whether it signals continued growth and expansion or a pullback — I use this to prep my forecast notes before QBRs, so keep it focused on the directional read, not the raw numbers.",
    created_at: '2026-09-20T00:00:00Z',
  },
  {
    id: nextSavedPromptId++,
    user_id: CURRENT_USER,
    name: 'Imaging replacement opportunities',
    prompt_text:
      'List any CT, MR, ultrasound or interventional systems this account is likely to replace in the next 18 months, with the evidence (tenders, capital plans, construction projects) and the incumbent vendor where known.',
    created_at: '2026-10-08T00:00:00Z',
  },
];

function findSavedPrompt(id: string): SavedPrompt {
  const row = savedPrompts.find((p) => p.id === Number(id));
  if (!row) throw notFound(`Saved prompt ${id} not found`);
  return row;
}

route('research', 'GET', '/saved-prompts', () => ({
  prompts: [...savedPrompts].sort((a, b) => b.id - a.id),
}));

route('research', 'POST', '/saved-prompts', (req) => {
  if (savedPrompts.length >= MAX_SAVED_PROMPTS) {
    return reply(409, {
      detail: `You've reached the ${MAX_SAVED_PROMPTS}-prompt limit for saved prompts — remove one first.`,
    });
  }
  const body = bodyOf(req);
  const promptText = trimmedString(body.prompt_text);
  if (!promptText) return unprocessable('prompt_text must not be empty', ['body', 'prompt_text']);
  const row: SavedPrompt = {
    id: nextSavedPromptId++,
    user_id: CURRENT_USER,
    name: trimmedString(body.name) || 'Untitled prompt',
    prompt_text: promptText,
    created_at: nowIso(),
  };
  savedPrompts.push(row);
  return row;
});

route('research', 'PATCH', '/saved-prompts/:id', (req) => {
  const row = findSavedPrompt(req.params.id);
  const body = bodyOf(req);
  const name = trimmedString(body.name);
  const promptText = trimmedString(body.prompt_text);
  if (name !== undefined) row.name = name || row.name;
  if (promptText !== undefined && promptText) row.prompt_text = promptText;
  row.updated_at = nowIso();
  return row;
});

route('research', 'DELETE', '/saved-prompts/:id', (req) => {
  const row = findSavedPrompt(req.params.id);
  savedPrompts.splice(savedPrompts.indexOf(row), 1);
  return reply(204, null);
});
