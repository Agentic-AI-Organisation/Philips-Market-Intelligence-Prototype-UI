/**
 * research-api — the Accounts page's account lists:
 * - GET /accounts (+ /accounts-with-signals): the user's visible accounts,
 *   with search, sort (name_asc | name_desc; default newest first), a
 *   source filter and each row's source badge.
 * - /my-accounts: the add picker's sources, add and remove.
 * - /additional-accounts: custom accounts (create, edit, delete, CSV bulk).
 * - /account-views: saved views (up to 10) and which one opens by default.
 *
 * State lives in ./data/accountScope.ts; error codes match research-api.
 */

import type { ClientSummary } from '~/api/client';

import {
  ACCOUNTS,
  NAMED_ACCOUNT_IDS,
  findAccount,
  isCustomAccount,
  registerCustomAccount,
  unregisterCustomAccount,
  updateCustomAccount,
} from './data/accounts';
import {
  MAX_VIEWS,
  customAccountMeta,
  defaultView,
  displaySource,
  excludeAccount,
  forgetAccount,
  includeAccount,
  isVisible,
  territoryIds,
  viewAccountIds,
  views,
  visibleAccountIds,
  type AccountSource,
  type SavedView,
} from './data/accountScope';
import { signalColumnRows } from './signalsApi';
import { reply, route, type MockRequest } from './server';
import {
  CURRENT_USER,
  accountNotFound,
  apiError,
  bodyOf,
  nowIso,
  queryInt,
  queryOne,
  trimmedString,
  uuid,
} from './util';
import { prototypeIsAdmin } from '~/prototype/roles';

const SOURCES: readonly AccountSource[] = ['territory', 'all', 'additional'];
const NAME_MAX = 200;

// ---------------------------------------------------------------------------
// Paging helpers
// ---------------------------------------------------------------------------

function pageArgs(req: MockRequest) {
  const limit = queryInt(req, 'limit', 100);
  const offset = Math.max(0, queryInt(req, 'offset', 0));
  if (limit < 1 || limit > 500) {
    throw reply(422, {
      detail: [
        {
          loc: ['query', 'limit'],
          msg: 'Input should be less than or equal to 500',
          type: 'less_than_equal',
        },
      ],
    });
  }
  return { limit, offset };
}

function sourceArg(req: MockRequest): AccountSource | null {
  const raw = queryOne(req, 'source');
  if (!raw) return null;
  if (!SOURCES.includes(raw as AccountSource)) {
    throw reply(422, {
      detail: [
        {
          loc: ['query', 'source'],
          msg: "Input should be 'territory', 'all' or 'additional'",
          type: 'literal_error',
        },
      ],
    });
  }
  return raw as AccountSource;
}

/** Newest first: custom accounts (newest created first), then the CRM list. */
function recencyOrder(ids: string[]): string[] {
  const created = (id: string) => customAccountMeta.get(id)?.created_at ?? '';
  const custom = ids.filter(isCustomAccount).sort((a, b) => (created(a) < created(b) ? 1 : -1));
  return [...custom, ...ids.filter((id) => !isCustomAccount(id))];
}

/** research-api's list_accounts_by_source over a base set of ids. */
function listIds(req: MockRequest, base: string[]): string[] {
  const isAdmin = prototypeIsAdmin();
  const source = sourceArg(req);
  let ids = base;
  if (source === 'additional') ids = ids.filter(isCustomAccount);
  else if (source === 'territory' && !isAdmin) ids = ids.filter((id) => territoryIds.has(id));
  else if (source === 'territory' || (source === 'all' && isAdmin)) {
    ids = ids.filter((id) => !isCustomAccount(id));
  } else if (source === 'all') {
    ids = ids.filter((id) => !isCustomAccount(id) && !territoryIds.has(id));
  }
  const search = queryOne(req, 'search')?.trim().toLowerCase();
  if (search) {
    ids = ids.filter((id) => findAccount(id)?.hospital_name.toLowerCase().includes(search));
  }
  const sort = queryOne(req, 'sort');
  if (sort === 'name_asc' || sort === 'name_desc') {
    const name = (id: string) => findAccount(id)?.hospital_name ?? '';
    ids = [...ids].sort((a, b) => name(a).localeCompare(name(b)));
    if (sort === 'name_desc') ids.reverse();
  } else {
    ids = recencyOrder(ids);
  }
  return ids;
}

function row(accountId: string): ClientSummary {
  return { ...findAccount(accountId)!, source: displaySource(accountId) };
}

function page(req: MockRequest, base: string[]) {
  const { limit, offset } = pageArgs(req);
  const ids = listIds(req, base);
  return {
    items: ids.slice(offset, offset + limit).map(row),
    total: ids.length,
    limit,
    offset,
  };
}

function withSignals(p: ReturnType<typeof page>, view?: SavedView) {
  return {
    ...p,
    signals: signalColumnRows(
      p.items.map((i) => i.account_id),
      view
    ),
  };
}

// ---------------------------------------------------------------------------
// GET /accounts (+ detail, logo)
// ---------------------------------------------------------------------------

route('research', 'GET', '/accounts', (req) => page(req, visibleAccountIds()), { delayMs: 150 });

route(
  'research',
  'GET',
  '/accounts-with-signals',
  (req) => withSignals(page(req, visibleAccountIds())),
  { delayMs: 200 }
);

// Outside the user's accounts = not found, same as research-api.
route('research', 'GET', '/accounts/:accountId', (req) => {
  const account = findAccount(req.params.accountId);
  if (!account || !isVisible(account.account_id)) return accountNotFound(req.params.accountId);
  return { ...account, source: displaySource(account.account_id) };
});

const logos = new Map<string, Blob>();

// Only custom accounts uploaded with a logo have one in the prototype.
route('research', 'GET', '/accounts/:accountId/logo', (req) => {
  const logo = logos.get(req.params.accountId);
  return logo ?? reply(404, { detail: `No logo stored for account ${req.params.accountId}` });
});

// ---------------------------------------------------------------------------
// /my-accounts — the add picker
// ---------------------------------------------------------------------------

function customIds(): string[] {
  return ACCOUNTS.filter((a) => isCustomAccount(a.account_id)).map((a) => a.account_id);
}

function crmIds(): string[] {
  return ACCOUNTS.filter((a) => !isCustomAccount(a.account_id)).map((a) => a.account_id);
}

function pickerRow(accountId: string, inView: boolean) {
  const meta = customAccountMeta.get(accountId);
  return {
    ...row(accountId),
    already_in_view: inView,
    ...(meta ? { created_by: meta.created_by, is_owner: meta.created_by === CURRENT_USER } : {}),
  };
}

function pickerPage(req: MockRequest, ids: string[], inView: (id: string) => boolean) {
  const { limit, offset } = pageArgs(req);
  const search = queryOne(req, 'search')?.trim().toLowerCase();
  const matched = search
    ? ids.filter((id) => findAccount(id)?.hospital_name.toLowerCase().includes(search))
    : ids;
  return {
    items: matched.slice(offset, offset + limit).map((id) => pickerRow(id, inView(id))),
    total: matched.length,
    limit,
    offset,
  };
}

function sourceIds(source: AccountSource): string[] {
  if (source === 'additional') return recencyOrder(customIds());
  // Territory means nothing for an admin — it behaves like "all".
  if (source === 'territory' && !prototypeIsAdmin()) {
    return crmIds().filter((id) => territoryIds.has(id));
  }
  return crmIds();
}

route('research', 'GET', '/my-accounts/sources/:source', (req) => {
  const source = req.params.source as AccountSource;
  if (!SOURCES.includes(source)) {
    return reply(422, {
      detail: [{ loc: ['path', 'source'], msg: 'Unknown source', type: 'literal_error' }],
    });
  }
  return pickerPage(req, sourceIds(source), isVisible);
});

function accountIdsOf(body: Record<string, unknown>): string[] {
  const raw = body.account_ids;
  if (!Array.isArray(raw) || raw.length === 0) {
    throw reply(422, {
      detail: [{ loc: ['body', 'account_ids'], msg: 'List should have at least 1 item', type: 'too_short' }],
    });
  }
  return [...new Set(raw.filter((v): v is string => typeof v === 'string'))];
}

route('research', 'POST', '/my-accounts/add', (req) => {
  const ids = accountIdsOf(bodyOf(req));
  const unknown = ids.find((id) => !findAccount(id));
  if (unknown) return accountNotFound(unknown);
  for (const id of ids) includeAccount(id);
  return reply(204, null);
});

route('research', 'DELETE', '/my-accounts/:accountId', (req) => {
  const id = req.params.accountId;
  if (!findAccount(id)) return accountNotFound(id);
  excludeAccount(id);
  return reply(204, null);
});

// ---------------------------------------------------------------------------
// /additional-accounts — custom accounts
// ---------------------------------------------------------------------------

function formValue(form: FormData | Record<string, unknown>, key: string): string | undefined {
  if (form instanceof FormData) {
    const v = form.get(key);
    return typeof v === 'string' ? v : undefined;
  }
  const v = form[key];
  return typeof v === 'string' ? v : undefined;
}

function clean(v: string | undefined | null): string | null {
  const t = (v ?? '').trim();
  return t || null;
}

function normalisedWebsite(v: string | null): string | null {
  return v ? v.toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/+$/, '') : null;
}

/** 409 naming which field collides — against custom AND CRM accounts. */
function checkUnique(name: string, website: string | null, except?: string) {
  const lower = name.toLowerCase();
  const site = normalisedWebsite(website);
  for (const a of ACCOUNTS) {
    if (a.account_id === except) continue;
    if (a.hospital_name.toLowerCase() === lower) {
      throw apiError(409, 4100, `An account named "${name}" already exists.`);
    }
  }
  if (site) {
    for (const a of ACCOUNTS) {
      if (a.account_id === except) continue;
      if (normalisedWebsite(a.website ?? null) === site) {
        throw apiError(409, 4098, 'An account with this website already exists.');
      }
    }
  }
}

function validName(raw: string | undefined): string {
  const name = (raw ?? '').trim();
  if (!name) throw apiError(400, 4004, 'Invalid custom account: Name is required.');
  if (name.length > NAME_MAX) {
    throw apiError(400, 4004, `Invalid custom account: Name must be at most ${NAME_MAX} characters.`);
  }
  return name;
}

function customAccountResponse(accountId: string) {
  const a = findAccount(accountId)!;
  const meta = customAccountMeta.get(accountId)!;
  return {
    account_id: accountId,
    name: a.hospital_name,
    city: a.location.city || null,
    country: a.location.country || null,
    website: a.website ?? null,
    market: meta.market,
    created_by: meta.created_by,
    created_at: meta.created_at,
    updated_at: meta.updated_at,
    has_logo: logos.has(accountId),
    is_owner: meta.created_by === CURRENT_USER,
  };
}

function createCustom(fields: {
  name: string;
  city: string | null;
  country: string | null;
  website: string | null;
  market: string | null;
}): string {
  const account_id = `CUST-${uuid().replace(/-/g, '')}`;
  registerCustomAccount({ account_id, ...fields });
  const now = nowIso();
  customAccountMeta.set(account_id, {
    market: fields.market,
    created_by: CURRENT_USER,
    created_at: now,
    updated_at: now,
  });
  // Added to the creator's own list straight away.
  includeAccount(account_id);
  return account_id;
}

function findCustom(accountId: string) {
  const meta = customAccountMeta.get(accountId);
  if (!meta || !findAccount(accountId)) {
    throw apiError(404, 4065, `Custom account ${accountId} not found`);
  }
  if (meta.created_by !== CURRENT_USER && !prototypeIsAdmin()) {
    throw apiError(403, 4032, 'Only its creator or an admin can change this custom account.');
  }
  return meta;
}

function logoOf(form: unknown): File | null {
  if (!(form instanceof FormData)) return null;
  const f = form.get('logo');
  if (!(f instanceof File) || !f.name) return null;
  if (!/\.(png|jpe?g)$/i.test(f.name)) {
    throw apiError(400, 4004, 'Invalid custom account: the logo must be a .png, .jpg or .jpeg file.');
  }
  if (f.size > 5 * 1024 * 1024) {
    throw apiError(400, 4004, 'Invalid custom account: the logo must be at most 5 MB.');
  }
  return f;
}

route('research', 'POST', '/additional-accounts', (req) => {
  const form = req.body instanceof FormData ? req.body : bodyOf(req);
  const name = validName(formValue(form, 'name'));
  const website = clean(formValue(form, 'website'));
  checkUnique(name, website);
  const logo = logoOf(req.body);
  const id = createCustom({
    name,
    city: clean(formValue(form, 'city')),
    country: clean(formValue(form, 'country')),
    website,
    market: clean(formValue(form, 'market')),
  });
  if (logo) logos.set(id, logo);
  return reply(201, { ...customAccountResponse(id), job_ids: [uuid()] });
});

route('research', 'PATCH', '/additional-accounts/:accountId', (req) => {
  const id = req.params.accountId;
  const meta = findCustom(id);
  const form = req.body instanceof FormData ? req.body : bodyOf(req);
  const current = findAccount(id)!;
  const rawName = formValue(form, 'name');
  const name = rawName === undefined ? current.hospital_name : validName(rawName);
  const rawWebsite = formValue(form, 'website');
  const website = rawWebsite === undefined ? (current.website ?? null) : clean(rawWebsite);
  checkUnique(name, website, id);
  const rawCity = formValue(form, 'city');
  const rawCountry = formValue(form, 'country');
  const rawMarket = formValue(form, 'market');
  updateCustomAccount(id, {
    name,
    website,
    ...(rawCity !== undefined ? { city: clean(rawCity) } : {}),
    ...(rawCountry !== undefined ? { country: clean(rawCountry) } : {}),
  });
  if (rawMarket !== undefined) meta.market = clean(rawMarket);
  const logo = logoOf(req.body);
  if (logo) logos.set(id, logo);
  meta.updated_at = nowIso();
  return customAccountResponse(id);
});

// Gone for every user who had added it.
route('research', 'DELETE', '/additional-accounts/:accountId', (req) => {
  const id = req.params.accountId;
  findCustom(id);
  forgetAccount(id);
  customAccountMeta.delete(id);
  logos.delete(id);
  unregisterCustomAccount(id);
  return reply(204, null);
});

// One attempt per row; a bad row never blocks the rest.
route('research', 'POST', '/additional-accounts/bulk', (req) => {
  const rows = bodyOf(req).rows;
  if (!Array.isArray(rows) || rows.length === 0) {
    return reply(422, {
      detail: [{ loc: ['body', 'rows'], msg: 'List should have at least 1 item', type: 'too_short' }],
    });
  }
  const results = rows.map((raw, row_index) => {
    const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
    try {
      const name = validName(trimmedString(r.name));
      const website = clean(trimmedString(r.website));
      checkUnique(name, website);
      const account_id = createCustom({
        name,
        city: clean(trimmedString(r.city)),
        country: clean(trimmedString(r.country)),
        website,
        market: clean(trimmedString(r.market)),
      });
      return { row_index, status: 'created' as const, account_id, error: null };
    } catch (e) {
      const body = (e as { body?: { error_desc?: string } }).body;
      return {
        row_index,
        status: 'failed' as const,
        account_id: null,
        error: body?.error_desc ?? 'Could not create this account.',
      };
    }
  });
  return {
    results,
    job_ids: results.filter((r) => r.status === 'created').map(() => uuid()),
  };
});

// ---------------------------------------------------------------------------
// /account-views — saved views
// ---------------------------------------------------------------------------

function findView(viewId: string): SavedView {
  const view = views.get(viewId);
  if (!view) throw apiError(404, 4066, `Account view ${viewId} not found`);
  return view;
}

function summary(view: SavedView) {
  return {
    view_id: view.view_id,
    name: view.name,
    account_count: viewAccountIds(view).length,
    created_at: view.created_at,
    updated_at: view.updated_at,
  };
}

function validViewName(raw: unknown, except?: SavedView): string {
  const name = typeof raw === 'string' ? raw.trim() : '';
  if (!name) {
    throw reply(422, {
      detail: [{ loc: ['body', 'name'], msg: 'name must not be empty', type: 'value_error' }],
    });
  }
  if (name.length > 100) {
    throw reply(422, {
      detail: [{ loc: ['body', 'name'], msg: 'name must be at most 100 characters', type: 'value_error' }],
    });
  }
  for (const v of views.values()) {
    if (v !== except && v.name.toLowerCase() === name.toLowerCase()) {
      throw apiError(409, 4067, `You already have a view named "${name}".`);
    }
  }
  return name;
}

// Registered before /account-views/:viewId so "default" is not taken as an id.
route('research', 'GET', '/account-views/default', () => ({
  view_id: defaultView.id && views.has(defaultView.id) ? defaultView.id : null,
}));

route('research', 'PUT', '/account-views/default', (req) => {
  const raw = bodyOf(req).view_id;
  const viewId = typeof raw === 'string' && raw ? raw : null;
  if (viewId) findView(viewId);
  defaultView.id = viewId;
  return { view_id: viewId };
});

route('research', 'GET', '/account-views', () =>
  [...views.values()].sort((a, b) => (a.created_at < b.created_at ? -1 : 1)).map(summary)
);

route('research', 'POST', '/account-views', (req) => {
  const body = bodyOf(req);
  if (views.size >= MAX_VIEWS) {
    return apiError(409, 4099, `You can have at most ${MAX_VIEWS} views. Delete one to add another.`);
  }
  const name = validViewName(body.name);
  const sourceId = typeof body.source_view_id === 'string' && body.source_view_id ? body.source_view_id : null;
  const source = sourceId ? findView(sourceId) : null;
  const accountIds = body.start_empty
    ? []
    : source
      ? viewAccountIds(source)
      : visibleAccountIds();
  const now = nowIso();
  const view: SavedView = {
    view_id: uuid(),
    name,
    accountIds: new Set(accountIds),
    created_at: now,
    updated_at: now,
    // A new view starts with no columns of its own.
    standardPrefs: new Map(),
    personalPrefs: new Map(),
  };
  views.set(view.view_id, view);
  return reply(201, summary(view));
});

route('research', 'PATCH', '/account-views/:viewId', (req) => {
  const view = findView(req.params.viewId);
  view.name = validViewName(bodyOf(req).name, view);
  view.updated_at = nowIso();
  return summary(view);
});

route('research', 'DELETE', '/account-views/:viewId', (req) => {
  const view = findView(req.params.viewId);
  views.delete(view.view_id);
  if (defaultView.id === view.view_id) defaultView.id = null;
  return reply(204, null);
});

route('research', 'GET', '/account-views/:viewId/accounts', (req) =>
  page(req, viewAccountIds(findView(req.params.viewId)))
);

route(
  'research',
  'GET',
  '/account-views/:viewId/accounts-with-signals',
  (req) => {
    const view = findView(req.params.viewId);
    return withSignals(page(req, viewAccountIds(view)), view);
  },
  { delayMs: 200 }
);

// One merged picker list; already_in_view = in this view.
route('research', 'GET', '/account-views/:viewId/sources', (req) => {
  const view = findView(req.params.viewId);
  const source = sourceArg(req);
  const ids = source
    ? sourceIds(source)
    : [...recencyOrder(customIds()), ...crmIds()];
  const inView = new Set(viewAccountIds(view));
  return pickerPage(req, ids, (id) => inView.has(id));
});

route('research', 'POST', '/account-views/:viewId/accounts/add', (req) => {
  const view = findView(req.params.viewId);
  const ids = accountIdsOf(bodyOf(req));
  const unknown = ids.find((id) => !findAccount(id));
  if (unknown) return accountNotFound(unknown);
  for (const id of ids) {
    // Adding to a view also adds it to "All accounts".
    if (!isVisible(id)) includeAccount(id);
    view.accountIds.add(id);
  }
  view.updated_at = nowIso();
  // Every personal column already has data for every account in the mock.
  return { job_ids: [] };
});

route('research', 'DELETE', '/account-views/:viewId/accounts/:accountId', (req) => {
  const view = findView(req.params.viewId);
  if (!view.accountIds.delete(req.params.accountId)) {
    return accountNotFound(req.params.accountId);
  }
  view.updated_at = nowIso();
  return reply(204, null);
});

// A starter view so the views menu has something in it.
(() => {
  const now = '2026-12-15T09:00:00Z';
  const starter: SavedView = {
    view_id: 'view-key-health-systems',
    name: 'Key health systems',
    accountIds: new Set(NAMED_ACCOUNT_IDS),
    created_at: now,
    updated_at: now,
    standardPrefs: new Map([
      [1, { column_order: 1, is_visible: true }],
      [4, { column_order: 2, is_visible: true }],
    ]),
    personalPrefs: new Map([[1, { column_order: 3, is_visible: true }]]),
  };
  views.set(starter.view_id, starter);
})();
