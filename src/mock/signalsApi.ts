/**
 * research-api smart columns: GET /personal-signals (+ personal CRUD and
 * preferences), per-user standard-column show/hide (/standard-signals/...),
 * the admin standard catalog (/standard-signals), notification
 * subscriptions, the Deep dive question for a cell, and the legacy
 * /account-signals + personal-signal generation triggers.
 */

import { findAccount, indexOfAccount, profileFor } from './data/accounts';
import {
  nextViewColumnOrder,
  viewAccountIds,
  views,
  visibleAccountIds,
  type ColumnPref,
  type SavedView,
} from './data/accountScope';
import {
  GENERATION_DELAY_MS,
  ROW_ID_STRIDE,
  allAccountIds,
  catalog,
  cellRefreshFor,
  jobStatus,
  markCellRefresh,
  nextPersonalColumnId,
  nextStandardId,
  personalColumnForAnyId,
  personalColumnForGroupId,
  personalColumns,
  publicCatalogRow,
  signalCell,
  standardPrefs,
  standardSubscriptions,
  startJob,
  type PersonalColumn,
} from './data/signals';
import { buildDeepDiveQuery } from './deepDive';
import { smartColumnNote } from './docAnswers';
import { notFound, reply, route, type MockRequest } from './server';
import {
  CURRENT_USER,
  accountNotFound,
  apiError,
  bodyOf,
  hash,
  nowIso,
  queryAll,
  requireAdmin,
  trimmedString,
  unprocessable,
  uuid,
} from './util';

const TITLE_MAX = 200;

function normalizeTitle(t: string) {
  return t.trim().replace(/\s+/g, ' ').toLowerCase();
}

// ---------------------------------------------------------------------------
// Row builders (GET /personal-signals shape)
// ---------------------------------------------------------------------------

export interface SignalColumnRow {
  id: number;
  account_id: string;
  user_id: string | null;
  is_standard: boolean;
  standard_column_id: number | null;
  signal_group_id: number | null;
  signal_title: string;
  signal_prompt: string;
  signal_output: string | null;
  column_order: number | null;
  is_subscribed: boolean | null;
  citation_sources: Record<string, string>;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  generation_job_id?: string | null;
}

function personalRow(
  col: PersonalColumn,
  accountId: string,
  columnOrder = col.column_order
): SignalColumnRow {
  const cell = signalCell(
    accountId,
    col.signal_title,
    col.signal_prompt,
    col.ready_at,
    cellRefreshFor('p', col.id, accountId)
  );
  // Account documents enabled for smart columns feed every custom column
  // from their next refresh — the cell carries the best-matching sentence.
  if (col.ready_at <= Date.now()) {
    const note = smartColumnNote(
      accountId,
      `${col.signal_title} ${col.signal_prompt}`,
      Date.parse(cell.updated_at),
      'custom'
    );
    if (note) cell.output = cell.output ? `${cell.output} ${note}` : note;
  }
  return {
    id: col.id * ROW_ID_STRIDE + indexOfAccount(accountId) + 1,
    account_id: accountId,
    user_id: CURRENT_USER,
    is_standard: false,
    standard_column_id: null,
    signal_group_id: col.id,
    signal_title: col.signal_title,
    signal_prompt: col.signal_prompt,
    signal_output: cell.output,
    column_order: columnOrder,
    is_subscribed: col.subscribed,
    citation_sources: cell.citation_sources ?? {},
    created_by: CURRENT_USER,
    created_at: col.created_at,
    updated_at: cell.output === null ? col.updated_at : cell.updated_at,
  };
}

function standardRow(
  c: (typeof catalog)[number],
  accountId: string,
  columnOrder: number
): SignalColumnRow {
  const cell = signalCell(
    accountId,
    c.signal_title,
    c.signal_prompt,
    c.ready_at,
    cellRefreshFor('s', c.id, accountId)
  );
  // Organization documents marked for smart columns feed standard columns.
  if (c.ready_at <= Date.now()) {
    const note = smartColumnNote(
      accountId,
      `${c.signal_title} ${c.signal_prompt}`,
      Date.parse(cell.updated_at),
      'standard'
    );
    if (note) cell.output = cell.output ? `${cell.output} ${note}` : note;
  }
  return {
    id: -c.id,
    account_id: accountId,
    user_id: CURRENT_USER,
    is_standard: true,
    standard_column_id: c.id,
    signal_group_id: null,
    signal_title: c.signal_title,
    signal_prompt: c.signal_prompt,
    signal_output: cell.output,
    column_order: columnOrder,
    is_subscribed: null,
    citation_sources: cell.citation_sources ?? {},
    created_by: null,
    created_at: cell.updated_at,
    updated_at: cell.updated_at,
  };
}

/** Signal rows for these accounts: "All accounts" columns by default, or a
 * saved view's own columns. */
export function signalColumnRows(accountIds: string[], view?: SavedView): SignalColumnRow[] {
  const standard = catalog
    .filter((c) => c.is_active)
    .flatMap((c) => {
      const pref = view ? view.standardPrefs.get(c.id) : standardPrefs.get(c.id);
      return pref?.is_visible ? [{ c, order: pref.column_order }] : [];
    });
  const personal = personalColumns.flatMap((col) => {
    if (!view) return col.is_visible ? [{ col, order: col.column_order }] : [];
    const pref = view.personalPrefs.get(col.id);
    return pref?.is_visible ? [{ col, order: pref.column_order }] : [];
  });
  const rows: SignalColumnRow[] = [];
  for (const accountId of accountIds) {
    for (const { c, order } of standard) rows.push(standardRow(c, accountId, order));
    for (const { col, order } of personal) rows.push(personalRow(col, accountId, order));
  }
  return rows.sort((a, b) =>
    a.account_id === b.account_id
      ? (a.column_order ?? 0) - (b.column_order ?? 0)
      : a.account_id < b.account_id
        ? -1
        : 1
  );
}

function requestedAccounts(req: MockRequest): string[] {
  const ids = queryAll(req, 'account_id');
  if (ids.length === 0) return visibleAccountIds();
  return [...new Set(ids)].filter((id) => findAccount(id));
}

/** Next slot at the end of this user's combined (standard + personal) order. */
function nextColumnOrder(): number {
  const orders = [
    ...[...standardPrefs.values()].map((p) => p.column_order),
    ...personalColumns.map((c) => c.column_order),
  ];
  return (orders.length ? Math.max(...orders) : 0) + 1;
}

/** A generation job for a new/changed column over these accounts. */
function columnJob(accountCount: number): { jobId: string; readyAt: number } {
  const readyAt = Date.now() + GENERATION_DELAY_MS;
  return { jobId: startJob(uuid(), accountCount, readyAt), readyAt };
}

// ---------------------------------------------------------------------------
// GET /personal-signals + personal column CRUD
// ---------------------------------------------------------------------------

route('research', 'GET', '/personal-signals', (req) =>
  signalColumnRows(requestedAccounts(req))
);

// Legacy list — same content, AccountSignal shape.
route('research', 'GET', '/account-signals', (req) =>
  signalColumnRows(requestedAccounts(req)).map((r) => ({
    id: r.id,
    account_id: r.account_id,
    signal_title: r.signal_title,
    signal_prompt: r.signal_prompt,
    signal_output: r.signal_output,
    created_at: r.created_at,
    updated_at: r.updated_at,
  }))
);

function findPersonal(id: string): PersonalColumn {
  const col = personalColumnForAnyId(Number(id));
  if (!col) throw notFound(`Signal column ${id} not found`);
  return col;
}

function accountForRowId(id: number): string {
  if (id < ROW_ID_STRIDE) return visibleAccountIds()[0] ?? allAccountIds()[0];
  const index = (id % ROW_ID_STRIDE) - 1;
  return allAccountIds()[index] ?? allAccountIds()[0];
}

route('research', 'POST', '/personal-signals', (req) => {
  const body = bodyOf(req);
  const title = trimmedString(body.signal_title);
  const prompt = trimmedString(body.signal_prompt);
  const viewId = trimmedString(body.view_id) || null;
  if (!title) return unprocessable('signal_title must not be empty', ['body', 'signal_title']);
  if (title.length > TITLE_MAX) return unprocessable(`signal_title must be at most ${TITLE_MAX} characters`, ['body', 'signal_title']);
  if (!prompt) return unprocessable('signal_prompt must not be empty', ['body', 'signal_prompt']);
  if (personalColumns.some((c) => normalizeTitle(c.signal_title) === normalizeTitle(title))) {
    return apiError(409, 4056, `You already have a signal titled "${title}".`);
  }
  if (personalColumns.some((c) => c.signal_prompt.trim() === prompt)) {
    return apiError(409, 4057, 'You already have a signal with this prompt.');
  }
  const view = viewId ? findView(viewId) : undefined;
  const scope = view ? viewAccountIds(view) : visibleAccountIds();
  const { jobId, readyAt } = columnJob(scope.length);
  const now = nowIso();
  const col: PersonalColumn = {
    id: nextPersonalColumnId(),
    signal_title: title,
    signal_prompt: prompt,
    column_order: nextColumnOrder(),
    created_at: now,
    updated_at: now,
    ready_at: readyAt,
    subscribed: false,
    // Created inside a saved view: that view only, not "All accounts".
    is_visible: !view,
  };
  personalColumns.push(col);
  if (view) {
    view.personalPrefs.set(col.id, { column_order: nextViewColumnOrder(view), is_visible: true });
  }
  return reply(
    201,
    allAccountIds().map((accountId) => ({
      ...personalRow(col, accountId),
      generation_job_id: jobId,
    }))
  );
});

route('research', 'PATCH', '/personal-signals/:id', (req) => {
  const col = findPersonal(req.params.id);
  const body = bodyOf(req);
  const title = trimmedString(body.signal_title);
  const prompt = trimmedString(body.signal_prompt);
  let jobId: string | null = null;
  if (title !== undefined) {
    if (!title) return unprocessable('signal_title must not be empty', ['body', 'signal_title']);
    const clash = personalColumns.some(
      (c) => c !== col && normalizeTitle(c.signal_title) === normalizeTitle(title)
    );
    if (clash) return apiError(409, 4056, `You already have a signal titled "${title}".`);
    col.signal_title = title;
  }
  if (prompt !== undefined) {
    if (!prompt) return unprocessable('signal_prompt must not be empty', ['body', 'signal_prompt']);
    if (prompt !== col.signal_prompt) {
      col.signal_prompt = prompt;
      // A changed prompt clears its output until the next generation run.
      const job = columnJob(visibleAccountIds().length);
      col.ready_at = job.readyAt;
      jobId = job.jobId;
    }
  }
  col.updated_at = nowIso();
  return {
    ...personalRow(col, accountForRowId(Number(req.params.id))),
    generation_job_id: jobId,
  };
});

route('research', 'DELETE', '/personal-signals/:id', (req) => {
  const col = findPersonal(req.params.id);
  personalColumns.splice(personalColumns.indexOf(col), 1);
  for (const view of views.values()) view.personalPrefs.delete(col.id);
  return reply(204, null);
});

route('research', 'PUT', '/personal-signals/:id/preference', (req) => {
  const col = findPersonal(req.params.id);
  const body = bodyOf(req);
  if (typeof body.column_order === 'number' && Number.isFinite(body.column_order)) {
    col.column_order = body.column_order;
  }
  if (typeof body.is_visible === 'boolean') col.is_visible = body.is_visible;
  return {
    id: Number(req.params.id),
    signal_group_id: col.id,
    account_id: accountForRowId(Number(req.params.id)),
    user_id: CURRENT_USER,
    column_order: col.column_order,
    is_visible: col.is_visible,
    updated_at: nowIso(),
  };
});

// ---------------------------------------------------------------------------
// Per-user standard-column show/hide + order
// ---------------------------------------------------------------------------

function prefResponse(standardColumnId: number) {
  const pref = standardPrefs.get(standardColumnId)!;
  return {
    user_id: CURRENT_USER,
    standard_column_id: standardColumnId,
    column_order: pref.column_order,
    is_visible: pref.is_visible,
    updated_at: pref.updated_at,
  };
}

function availableStandard(isShown: (id: number) => boolean) {
  return catalog
    .filter((c) => c.is_active && !isShown(c.id))
    .sort((a, b) => a.default_column_order - b.default_column_order)
    .map((c) => ({
      standard_column_id: c.id,
      signal_title: c.signal_title,
      signal_prompt: c.signal_prompt,
      column_order: c.default_column_order,
    }));
}

route('research', 'GET', '/standard-signals/available', () =>
  availableStandard((id) => Boolean(standardPrefs.get(id)?.is_visible))
);

route('research', 'POST', '/standard-signals/:id/subscribe', (req) => {
  const id = Number(req.params.id);
  const entry = catalog.find((c) => c.id === id && c.is_active);
  if (!entry) return notFound(`Standard signal ${req.params.id} not found`);
  const existing = standardPrefs.get(id);
  if (existing) {
    existing.is_visible = true;
    existing.updated_at = nowIso();
  } else {
    standardPrefs.set(id, {
      column_order: nextColumnOrder(),
      is_visible: true,
      updated_at: nowIso(),
    });
  }
  return reply(201, prefResponse(id));
});

route('research', 'PUT', '/standard-signals/:id/preference', (req) => {
  const id = Number(req.params.id);
  const pref = standardPrefs.get(id);
  if (!pref) {
    return notFound(`No preference for standard signal ${req.params.id} — add it first.`);
  }
  const body = bodyOf(req);
  if (typeof body.column_order === 'number' && Number.isFinite(body.column_order)) {
    pref.column_order = body.column_order;
  }
  if (typeof body.is_visible === 'boolean') pref.is_visible = body.is_visible;
  pref.updated_at = nowIso();
  return prefResponse(id);
});

// GET /signal-config — "All accounts" columns in one round trip.
route('research', 'GET', '/signal-config', () => {
  const titleOf = new Map(catalog.map((c) => [c.id, c.signal_title]));
  return {
    standard: {
      visible: [...standardPrefs.entries()]
        .filter(([id]) => catalog.some((c) => c.id === id && c.is_active))
        .map(([id, pref]) => ({
          standard_column_id: id,
          column_order: pref.column_order,
          is_visible: pref.is_visible,
          signal_title: titleOf.get(id) ?? '',
        })),
      available: availableStandard((id) => Boolean(standardPrefs.get(id)?.is_visible)),
    },
    personal: {
      visible: personalColumns.map((c) => ({
        signal_group_id: c.id,
        column_order: c.column_order,
        is_visible: c.is_visible,
        signal_title: c.signal_title,
      })),
      available: personalColumns
        .filter((c) => !c.is_visible)
        .map((c) => ({
          signal_group_id: c.id,
          signal_title: c.signal_title,
          signal_prompt: c.signal_prompt,
        })),
    },
  };
});

// ---------------------------------------------------------------------------
// A saved view's own columns (/account-views/{view_id}/...)
// ---------------------------------------------------------------------------

function findView(viewId: string): SavedView {
  const view = views.get(viewId);
  if (!view) throw apiError(404, 4066, `Account view ${viewId} not found`);
  return view;
}

function viewStandardOptions(view: SavedView) {
  const titleOf = new Map(catalog.map((c) => [c.id, c.signal_title]));
  return {
    visible: [...view.standardPrefs.entries()]
      .filter(([id]) => catalog.some((c) => c.id === id && c.is_active))
      .map(([id, pref]) => ({
        view_id: view.view_id,
        standard_column_id: id,
        column_order: pref.column_order,
        is_visible: pref.is_visible,
        signal_title: titleOf.get(id) ?? '',
      })),
    available: availableStandard((id) => Boolean(view.standardPrefs.get(id)?.is_visible)),
  };
}

function viewPersonalOptions(view: SavedView) {
  return {
    visible: personalColumns
      .filter((c) => view.personalPrefs.has(c.id))
      .map((c) => {
        const pref = view.personalPrefs.get(c.id)!;
        return {
          view_id: view.view_id,
          signal_group_id: c.id,
          column_order: pref.column_order,
          is_visible: pref.is_visible,
          signal_title: c.signal_title,
        };
      }),
    available: personalColumns
      .filter((c) => !view.personalPrefs.get(c.id)?.is_visible)
      .map((c) => ({
        signal_group_id: c.id,
        signal_title: c.signal_title,
        signal_prompt: c.signal_prompt,
      })),
  };
}

function applyPref(pref: ColumnPref, body: Record<string, unknown>) {
  if (typeof body.column_order === 'number' && Number.isFinite(body.column_order)) {
    pref.column_order = body.column_order;
  }
  if (typeof body.is_visible === 'boolean') pref.is_visible = body.is_visible;
}

route('research', 'GET', '/account-views/:viewId/signals', (req) => {
  const view = findView(req.params.viewId);
  const ids = queryAll(req, 'account_id');
  return signalColumnRows(
    ids.length ? [...new Set(ids)].filter((id) => findAccount(id)) : viewAccountIds(view),
    view
  );
});

route('research', 'GET', '/account-views/:viewId/standard-signals', (req) =>
  viewStandardOptions(findView(req.params.viewId))
);

route('research', 'POST', '/account-views/:viewId/standard-signals/:id/subscribe', (req) => {
  const view = findView(req.params.viewId);
  const id = Number(req.params.id);
  if (!catalog.some((c) => c.id === id && c.is_active)) {
    return notFound(`Standard signal ${req.params.id} not found`);
  }
  const pref = view.standardPrefs.get(id);
  if (pref) pref.is_visible = true;
  else view.standardPrefs.set(id, { column_order: nextViewColumnOrder(view), is_visible: true });
  const p = view.standardPrefs.get(id)!;
  return reply(201, { view_id: view.view_id, standard_column_id: id, ...p });
});

route('research', 'PUT', '/account-views/:viewId/standard-signals/:id/preference', (req) => {
  const view = findView(req.params.viewId);
  const id = Number(req.params.id);
  const pref = view.standardPrefs.get(id);
  if (!pref) return notFound(`Standard signal ${req.params.id} is not in this view — add it first.`);
  applyPref(pref, bodyOf(req));
  return { view_id: view.view_id, standard_column_id: id, ...pref };
});

route('research', 'GET', '/account-views/:viewId/personal-signals/options', (req) =>
  viewPersonalOptions(findView(req.params.viewId))
);

route('research', 'POST', '/account-views/:viewId/personal-signals/:groupId/add', (req) => {
  const view = findView(req.params.viewId);
  const col = personalColumnForGroupId(Number(req.params.groupId));
  if (!col) return notFound(`Signal group ${req.params.groupId} not found`);
  const pref = view.personalPrefs.get(col.id);
  if (pref) pref.is_visible = true;
  else view.personalPrefs.set(col.id, { column_order: nextViewColumnOrder(view), is_visible: true });
  // The column's data already exists for every account — nothing to backfill.
  return reply(201, {
    view_id: view.view_id,
    signal_group_id: col.id,
    ...view.personalPrefs.get(col.id)!,
    job_ids: [],
  });
});

route('research', 'PUT', '/account-views/:viewId/personal-signals/:groupId/preference', (req) => {
  const view = findView(req.params.viewId);
  const groupId = Number(req.params.groupId);
  const pref = view.personalPrefs.get(groupId);
  if (!pref) return notFound(`Signal group ${req.params.groupId} is not in this view — add it first.`);
  applyPref(pref, bodyOf(req));
  return { view_id: view.view_id, signal_group_id: groupId, ...pref };
});

route('research', 'GET', '/account-views/:viewId/signal-config', (req) => {
  const view = findView(req.params.viewId);
  return { standard: viewStandardOptions(view), personal: viewPersonalOptions(view) };
});

// ---------------------------------------------------------------------------
// On-demand refresh + generation progress
// ---------------------------------------------------------------------------

function refreshCells(kind: 's' | 'p', req: MockRequest) {
  const body = bodyOf(req);
  const accountIds = Array.isArray(body.account_ids)
    ? [...new Set(body.account_ids.filter((v): v is string => typeof v === 'string'))]
    : [];
  if (accountIds.length === 0) return unprocessable('account_ids must not be empty', ['body', 'account_ids']);
  if (accountIds.length > 100) return unprocessable('At most 100 account_ids per request', ['body', 'account_ids']);
  const signalId = typeof body.signal_id === 'number' ? body.signal_id : null;
  const columnIds =
    kind === 's'
      ? catalog.filter((c) => c.is_active && (signalId === null || c.id === signalId)).map((c) => c.id)
      : personalColumns.filter((c) => signalId === null || c.id === signalId).map((c) => c.id);
  if (signalId !== null && columnIds.length === 0) return notFound(`Signal ${signalId} not found`);
  // One job per account, landing 1.5–7.5 s apart so progress is visible.
  const start = Date.now();
  const job_ids = accountIds.map((accountId) => {
    const at = start + 1500 + (hash(`${accountId}:${start}`) % 6000);
    for (const id of columnIds) markCellRefresh(kind, id, accountId, at);
    return startJob(uuid(), 1, at);
  });
  return { job_ids };
}

route('research', 'POST', '/standard-signals/generate', (req) => refreshCells('s', req));
route('research', 'POST', '/personal-signals/generate', (req) => refreshCells('p', req));

route('research', 'GET', '/signal-generation/:jobId/status', (req) => {
  const status = jobStatus(req.params.jobId);
  return status ?? apiError(404, 4063, `No generation runs found for job ${req.params.jobId}`);
});

// ---------------------------------------------------------------------------
// Admin: standard catalog CRUD
// ---------------------------------------------------------------------------

function findCatalog(id: string) {
  const row = catalog.find((c) => c.id === Number(id));
  if (!row) throw notFound(`Standard signal ${id} not found`);
  return row;
}

route('research', 'GET', '/standard-signals', () => {
  requireAdmin();
  return catalog.map(publicCatalogRow);
});

route('research', 'POST', '/standard-signals', (req) => {
  requireAdmin();
  const body = bodyOf(req);
  const title = trimmedString(body.signal_title);
  const prompt = trimmedString(body.signal_prompt);
  if (!title) return unprocessable('signal_title must not be empty', ['body', 'signal_title']);
  if (title.length > TITLE_MAX) return unprocessable(`signal_title must be at most ${TITLE_MAX} characters`, ['body', 'signal_title']);
  if (!prompt) return unprocessable('signal_prompt must not be empty', ['body', 'signal_prompt']);
  if (catalog.some((c) => normalizeTitle(c.signal_title) === normalizeTitle(title))) {
    return reply(409, { detail: `A standard signal titled "${title}" already exists.` });
  }
  const now = nowIso();
  const row = {
    id: nextStandardId(),
    signal_title: title,
    signal_prompt: prompt,
    default_column_order: Math.max(0, ...catalog.map((c) => c.default_column_order)) + 1,
    is_active: true,
    created_at: now,
    updated_at: now,
    ready_at: 0,
  };
  const job = columnJob(visibleAccountIds().length);
  row.ready_at = job.readyAt;
  catalog.push(row);
  return reply(201, { ...publicCatalogRow(row), generation_job_id: job.jobId });
});

route('research', 'PATCH', '/standard-signals/:id', (req) => {
  requireAdmin();
  const row = findCatalog(req.params.id);
  let jobId: string | null = null;
  const body = bodyOf(req);
  const title = trimmedString(body.signal_title);
  const prompt = trimmedString(body.signal_prompt);
  if (title !== undefined) {
    if (!title) return unprocessable('signal_title must not be empty', ['body', 'signal_title']);
    const clash = catalog.some(
      (c) => c !== row && normalizeTitle(c.signal_title) === normalizeTitle(title)
    );
    if (clash) return reply(409, { detail: `A standard signal titled "${title}" already exists.` });
    row.signal_title = title;
  }
  if (prompt !== undefined) {
    if (!prompt) return unprocessable('signal_prompt must not be empty', ['body', 'signal_prompt']);
    if (prompt !== row.signal_prompt) {
      row.signal_prompt = prompt;
      const job = columnJob(visibleAccountIds().length);
      row.ready_at = job.readyAt;
      jobId = job.jobId;
    }
  }
  if (typeof body.default_column_order === 'number') {
    const clash = catalog.some(
      (c) => c !== row && c.default_column_order === body.default_column_order
    );
    if (clash) return reply(409, { detail: 'Another standard signal already uses that column order.' });
    row.default_column_order = body.default_column_order;
  }
  if (typeof body.is_active === 'boolean' && body.is_active !== row.is_active) {
    row.is_active = body.is_active;
    // Restored entries are refilled by the next generation run.
    if (row.is_active) row.ready_at = Date.now() + GENERATION_DELAY_MS;
  }
  row.updated_at = nowIso();
  return { ...publicCatalogRow(row), generation_job_id: jobId };
});

// Soft delete — hidden everywhere else, kept in the catalog for restore.
route('research', 'DELETE', '/standard-signals/:id', (req) => {
  requireAdmin();
  const row = findCatalog(req.params.id);
  row.is_active = false;
  row.updated_at = nowIso();
  return reply(204, null);
});

// ---------------------------------------------------------------------------
// Notification subscriptions (standard titles + the user's personal ones)
// ---------------------------------------------------------------------------

route('research', 'GET', '/notification-subscriptions', () => ({
  subscriptions: [
    ...catalog
      .filter((c) => c.is_active)
      .sort((a, b) => a.default_column_order - b.default_column_order)
      .map((c) => ({
        signal_title: c.signal_title,
        is_enabled: standardSubscriptions.get(c.id) ?? false,
        is_standard: true,
      })),
    ...personalColumns.map((c) => ({
      signal_title: c.signal_title,
      is_enabled: c.subscribed,
      is_standard: false,
    })),
  ],
}));

function setSubscription(title: string, enabled: boolean) {
  const personal = personalColumns.find((c) => c.signal_title === title);
  if (personal) {
    personal.subscribed = enabled;
    return { signal_title: title, is_enabled: enabled, is_standard: false };
  }
  const standard = catalog.find((c) => c.is_active && c.signal_title === title);
  if (standard) {
    standardSubscriptions.set(standard.id, enabled);
    return { signal_title: title, is_enabled: enabled, is_standard: true };
  }
  return notFound(`Unknown signal title "${title}"`);
}

route('research', 'PATCH', '/notification-subscriptions/:title/enable', (req) =>
  setSubscription(req.params.title, true)
);
route('research', 'PATCH', '/notification-subscriptions/:title/disable', (req) =>
  setSubscription(req.params.title, false)
);

// ---------------------------------------------------------------------------
// Personal-signal generation triggers (not used by the UI today)
// ---------------------------------------------------------------------------

function regeneratePersonal() {
  const readyAt = Date.now() + GENERATION_DELAY_MS;
  for (const col of personalColumns) col.ready_at = readyAt;
}

route('research', 'POST', '/accounts/:accountId/signals/generate-personal', (req) => {
  if (!findAccount(req.params.accountId)) return accountNotFound(req.params.accountId);
  regeneratePersonal();
  return {
    status: 'generation_triggered',
    detail: 'Signals will populate once research-agent processes the job.',
    job_id: uuid(),
  };
});

// Prototype only: run the scheduled refresh of every smart column now.
route('research', 'POST', '/prototype/refresh-smart-columns', () => {
  const readyAt = Date.now() + GENERATION_DELAY_MS;
  for (const col of personalColumns) col.ready_at = readyAt;
  for (const row of catalog) row.ready_at = readyAt;
  return { status: 'refresh_triggered', ready_in_ms: GENERATION_DELAY_MS };
});

route('research', 'POST', '/signals/generate-personal', () => {
  regeneratePersonal();
  const ids = allAccountIds();
  return {
    status: 'generation_triggered',
    detail: `Triggered ${ids.length} job(s) — signals will populate as research-agent processes each one.`,
    job_ids: ids.map(() => uuid()),
  };
});

// Deep dive on one smart-column cell: { signal_id, account_id } -> { query }.
// signal_id is the row id (negative for standard columns).
route('research', 'POST', '/signals/deep-dive-query', (req) => {
  const body = bodyOf(req);
  const accountId = trimmedString(body.account_id);
  const signalId = body.signal_id;
  if (!accountId) return unprocessable('Field required', ['body', 'account_id']);
  if (typeof signalId !== 'number') return unprocessable('Field required', ['body', 'signal_id']);
  if (!findAccount(accountId)) return accountNotFound(accountId);
  // The column may only be shown in a saved view, not "All accounts".
  const row = [
    ...signalColumnRows([accountId]),
    ...[...views.values()].flatMap((v) => signalColumnRows([accountId], v)),
  ].find((r) => r.id === signalId);
  if (!row || !row.signal_output) return notFound('Signal not found for this account');
  return {
    query: buildDeepDiveQuery({
      accountName: profileFor(accountId)?.name ?? accountId,
      title: row.signal_title,
      signalPrompt: row.signal_prompt,
      summary: row.signal_output,
      tags: [...new Set(Object.values(row.citation_sources))],
    }),
  };
});
