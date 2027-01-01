/**
 * Which accounts the prototype user sees, and their saved views — the mock
 * side of research-api's account_memberships / account_views tables
 * (app/services/accounts/my_accounts_service.py, account_views_service.py).
 *
 * Rules (same as research-api):
 * - An admin sees every CRM account by default; a regular user starts from
 *   their territory. "Add" writes an 'included' entry, "remove" an
 *   'excluded' one (admin or territory default) or clears the 'included' one.
 * - Custom ("additional") accounts are never anyone's default: only an
 *   explicit add shows them.
 * - A row's `source` badge is computed live, like research-api's
 *   source_resolution.py: 'additional' for custom, 'territory' for a
 *   non-admin's territory account, else 'all'.
 * - A saved view is a plain list of account ids, read through the user's
 *   live visible set (removing an account from "All accounts" hides it from
 *   every view). Up to 10 views. A view has its own column settings and
 *   starts with no columns.
 */

import { prototypeIsAdmin } from '~/prototype/roles';

import { ACCOUNTS, NAMED_ACCOUNT_IDS, isCustomAccount } from './accounts';

export type AccountSource = 'territory' | 'all' | 'additional';

// ---------------------------------------------------------------------------
// Territory + memberships
// ---------------------------------------------------------------------------

/** The prototype user's territory: the named health systems plus every
 * 20th generated account (~115 accounts), so a non-admin has a realistic,
 * smaller list. */
export const territoryIds: ReadonlySet<string> = new Set(
  ACCOUNTS.filter(
    (a, i) => NAMED_ACCOUNT_IDS.includes(a.account_id) || i % 20 === 0
  ).map((a) => a.account_id)
);

interface Membership {
  status: 'included' | 'excluded';
}

const memberships = new Map<string, Membership>();

/** The badge research-api computes live (source_resolution.py): custom ->
 * 'additional'; a non-admin's territory account -> 'territory'; else 'all'. */
export function displaySource(accountId: string, isAdmin = prototypeIsAdmin()): AccountSource {
  if (isCustomAccount(accountId)) return 'additional';
  if (!isAdmin && territoryIds.has(accountId)) return 'territory';
  return 'all';
}

/** Whether this account is in the user's "All accounts" list, and its badge. */
export function accountSourceFor(
  accountId: string,
  isAdmin = prototypeIsAdmin()
): { visible: boolean; source: AccountSource } {
  const source = displaySource(accountId, isAdmin);
  const m = memberships.get(accountId);
  if (m) return { visible: m.status === 'included', source };
  if (isCustomAccount(accountId)) return { visible: false, source };
  return { visible: isAdmin || territoryIds.has(accountId), source };
}

/** Every visible account id, in ACCOUNTS order. */
export function visibleAccountIds(isAdmin = prototypeIsAdmin()): string[] {
  return ACCOUNTS.filter((a) => accountSourceFor(a.account_id, isAdmin).visible).map(
    (a) => a.account_id
  );
}

export function isVisible(accountId: string): boolean {
  return accountSourceFor(accountId).visible;
}

export function includeAccount(accountId: string): void {
  memberships.delete(accountId);
  const isAdmin = prototypeIsAdmin();
  const isDefault =
    !isCustomAccount(accountId) &&
    (isAdmin || territoryIds.has(accountId));
  if (!isDefault) memberships.set(accountId, { status: 'included' });
}

export function excludeAccount(accountId: string): void {
  memberships.delete(accountId);
  const isDefault =
    !isCustomAccount(accountId) &&
    (prototypeIsAdmin() || territoryIds.has(accountId));
  if (isDefault) memberships.set(accountId, { status: 'excluded' });
}

export function forgetAccount(accountId: string): void {
  memberships.delete(accountId);
  for (const view of views.values()) view.accountIds.delete(accountId);
}

// ---------------------------------------------------------------------------
// Custom accounts' own fields
// ---------------------------------------------------------------------------

export interface CustomAccountMeta {
  market: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
}

export const customAccountMeta = new Map<string, CustomAccountMeta>();

// ---------------------------------------------------------------------------
// Saved views
// ---------------------------------------------------------------------------

export interface ColumnPref {
  column_order: number;
  is_visible: boolean;
}

export interface SavedView {
  view_id: string;
  name: string;
  accountIds: Set<string>;
  created_at: string;
  updated_at: string;
  /** standard_column_id -> this view's setting (only columns it has added). */
  standardPrefs: Map<number, ColumnPref>;
  /** signal_group_id -> this view's setting (only columns it has added). */
  personalPrefs: Map<number, ColumnPref>;
}

export const MAX_VIEWS = 10;

export const views = new Map<string, SavedView>();

export const defaultView: { id: string | null } = { id: null };

/** The view's accounts that are still visible to the user, in ACCOUNTS order. */
export function viewAccountIds(view: SavedView): string[] {
  return ACCOUNTS.filter(
    (a) => view.accountIds.has(a.account_id) && isVisible(a.account_id)
  ).map((a) => a.account_id);
}

/** Next column slot at the end of a view's combined order. */
export function nextViewColumnOrder(view: SavedView): number {
  const orders = [
    ...[...view.standardPrefs.values()].map((p) => p.column_order),
    ...[...view.personalPrefs.values()].map((p) => p.column_order),
  ];
  return (orders.length ? Math.max(...orders) : 0) + 1;
}
