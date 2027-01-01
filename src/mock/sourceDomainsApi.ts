/**
 * research-api — research source domains (admin only): websites the
 * research agent searches first for one account and one research area.
 * Backend: app/routers/external_research/source_domains.py.
 *
 * Error codes are research-api's own (origin/main): not found 4068, already
 * added 4069, active limit 4070. NOTE: the UI's SOURCE_DOMAIN_ERRORS
 * expects 4063 / 4097 / 4098 — a mismatch to raise with the UI developer.
 * The mock sends what the backend sends, so the prototype shows the real
 * behaviour.
 */

import { findAccount } from './data/accounts';
import { findArea } from './data/research';
import { reply, route } from './server';
import {
  accountNotFound,
  apiError,
  bodyOf,
  nowIso,
  queryOne,
  requireAdmin,
  unprocessable,
} from './util';

const MAX_ACTIVE = 20;
const DOMAIN_RE = /^[a-z0-9.-]+\.[a-z]{2,}$/;

interface SourceDomain {
  id: number;
  account_id: string;
  research_group_id: string;
  domain: string;
  notes: string | null;
  active: boolean;
  created_at: string;
  updated_at: string;
}

const domains: SourceDomain[] = [];
let nextId = 1;

function seed(accountId: string, group: string, domain: string, notes: string | null, active = true) {
  const at = '2026-12-10T10:00:00Z';
  domains.push({ id: nextId++, account_id: accountId, research_group_id: group, domain, notes, active, created_at: at, updated_at: at });
}
seed('ACCT-001d000001UK9pvAAD', 'RG_001', 'beckershospitalreview.com', 'Hospital leadership and M&A news');
seed('ACCT-001d000001UK9pvAAD', 'RG_001', 'fiercehealthcare.com', null);
seed('ACCT-001d000001UK9pvAAD', 'RG_003', 'modernhealthcare.com', 'Deals and capital projects', false);

function activeCount(accountId: string, group: string, exceptId?: number) {
  return domains.filter(
    (d) => d.account_id === accountId && d.research_group_id === group && d.active && d.id !== exceptId
  ).length;
}

function limitReached() {
  return apiError(
    409,
    4070,
    `At most ${MAX_ACTIVE} active source domains are allowed per account and research area.`
  );
}

function findDomain(id: string): SourceDomain {
  const d = domains.find((x) => x.id === Number(id));
  if (!d) throw apiError(404, 4068, `Source domain ${id} not found`);
  return d;
}

route('research', 'GET', '/research-source-domains', (req) => {
  requireAdmin();
  const accountId = queryOne(req, 'account_id');
  if (!accountId) return unprocessable('Field required', ['query', 'account_id']);
  const group = queryOne(req, 'research_group_id');
  return domains
    .filter((d) => d.account_id === accountId && (!group || d.research_group_id === group))
    .sort((a, b) =>
      a.research_group_id === b.research_group_id
        ? a.domain.localeCompare(b.domain)
        : a.research_group_id.localeCompare(b.research_group_id)
    );
});

route('research', 'POST', '/research-source-domains', (req) => {
  requireAdmin();
  const body = bodyOf(req);
  const accountId = typeof body.account_id === 'string' ? body.account_id : '';
  const group = typeof body.research_group_id === 'string' ? body.research_group_id : '';
  const domain = typeof body.domain === 'string' ? body.domain.trim().toLowerCase() : '';
  if (!accountId) return unprocessable('String should have at least 1 character', ['body', 'account_id']);
  if (!group) return unprocessable('String should have at least 1 character', ['body', 'research_group_id']);
  if (!DOMAIN_RE.test(domain)) return unprocessable(`Value error, Not a valid domain: '${domain}'`, ['body', 'domain']);
  const active = body.active === undefined ? true : body.active;
  if (typeof active !== 'boolean') return unprocessable('Input should be a valid boolean', ['body', 'active']);
  if (!findAccount(accountId)) return accountNotFound(accountId);
  if (!findArea(group)) return apiError(404, 4043, `Research area ${group} not found`);
  if (active && activeCount(accountId, group) >= MAX_ACTIVE) return limitReached();
  if (domains.some((d) => d.account_id === accountId && d.research_group_id === group && d.domain === domain)) {
    return apiError(409, 4069, `${domain} is already a source domain for this account and research area.`);
  }
  const now = nowIso();
  const notes = typeof body.notes === 'string' ? body.notes.trim() || null : null;
  const row: SourceDomain = {
    id: nextId++,
    account_id: accountId,
    research_group_id: group,
    domain,
    notes,
    active,
    created_at: now,
    updated_at: now,
  };
  domains.push(row);
  return reply(201, row);
});

route('research', 'PATCH', '/research-source-domains/:id', (req) => {
  requireAdmin();
  const row = findDomain(req.params.id);
  const body = bodyOf(req);
  if ('active' in body && typeof body.active !== 'boolean') {
    return unprocessable('Value error, Field cannot be null', ['body', 'active']);
  }
  if (body.active === true && !row.active) {
    if (activeCount(row.account_id, row.research_group_id, row.id) >= MAX_ACTIVE) return limitReached();
  }
  if ('notes' in body) {
    row.notes = typeof body.notes === 'string' ? body.notes.trim() || null : null;
  }
  if (typeof body.active === 'boolean') row.active = body.active;
  row.updated_at = nowIso();
  return row;
});

route('research', 'DELETE', '/research-source-domains/:id', (req) => {
  requireAdmin();
  const row = findDomain(req.params.id);
  domains.splice(domains.indexOf(row), 1);
  return reply(204, null);
});
