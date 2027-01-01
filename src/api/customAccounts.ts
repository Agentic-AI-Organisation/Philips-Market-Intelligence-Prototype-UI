import { axiosInstance, isAPIError } from '~/utils/apiClient';

import { ApiError } from './client';

// "Custom accounts" CRUD on research-api — any signed-in user can add one;
// only its creator or an admin can edit/delete it. Browsing them (and
// adding one to your own Accounts-page view) is myAccountsApi's "additional"
// source instead — this module is only create/update/delete/bulk-create.

export interface CustomAccount {
  account_id: string;
  name: string;
  city: string | null;
  country: string | null;
  website: string | null;
  market: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
  has_logo: boolean;
  /** The signed-in user created it. */
  is_owner: boolean;
}

export interface CustomAccountInput {
  name: string;
  city?: string | null;
  country?: string | null;
  website?: string | null;
  market?: string | null;
  /** Omitted on create = no logo; omitted on update = leave the existing one. */
  logo?: File | null;
}

export interface CustomAccountBulkRow {
  name: string;
  city?: string | null;
  country?: string | null;
  website?: string | null;
  market?: string | null;
  /** Downloaded server-side, best-effort — a failed download never fails the row. */
  logo_url?: string | null;
}

export interface CustomAccountBulkResult {
  row_index: number;
  status: 'created' | 'failed';
  account_id?: string | null;
  error?: string | null;
}

export interface CustomAccountBulkResponse {
  results: CustomAccountBulkResult[];
  /** Every generation job triggered for the newly created rows, collectively
   * (standard-signal + personal-signal-coverage backfill) — feed into
   * signalGenerationTracker the same way addAccountsToView's job_ids does. */
  job_ids: string[];
}

export interface CustomAccountCreateResult extends CustomAccount {
  /** Generation jobs this brand-new account triggered (standard-signal +
   * personal-signal-coverage backfill) — empty if nothing was needed or the
   * best-effort trigger failed server-side. */
  job_ids: string[];
}

type Method = 'post' | 'patch' | 'delete';

async function req<T>(method: Method, url: string, data?: unknown): Promise<T> {
  try {
    const response = await axiosInstance.request<T>({ method, url, data });
    return response.data;
  } catch (error) {
    if (isAPIError(error)) {
      // Validation failures come back as { error_code, error_desc,
      // correlation_id } (e.g. a duplicate name/website), FastAPI's
      // { detail } elsewhere — prefer error_desc so the real reason reaches
      // the UI.
      const body = error.response?.data as
        | { error_desc?: unknown; detail?: unknown; message?: unknown }
        | undefined;
      const pick = (v: unknown) =>
        typeof v === 'string' && v.trim() ? v.trim() : undefined;
      const detail =
        pick(body?.error_desc) ??
        pick(body?.detail) ??
        pick(body?.message) ??
        error.message;
      throw new ApiError(error.response?.status ?? 0, detail);
    }
    throw error;
  }
}

/**
 * Multipart body for create/update. A key present with `undefined` means
 * "don't touch" on update (the form field is omitted, so the backend leaves
 * it as-is); an explicit `''`/`null` is sent through so the backend can
 * actually clear a previously-set field.
 */
function toForm(input: Partial<CustomAccountInput>): FormData {
  const form = new FormData();
  if (input.name !== undefined) form.append('name', input.name.trim());
  if (input.city !== undefined) form.append('city', (input.city ?? '').trim());
  if (input.country !== undefined) form.append('country', (input.country ?? '').trim());
  if (input.website !== undefined) form.append('website', (input.website ?? '').trim());
  if (input.market !== undefined) form.append('market', (input.market ?? '').trim());
  if (input.logo) form.append('logo', input.logo);
  return form;
}

export const customAccountsApi = {
  // POST /additional-accounts (multipart) — 201. 409 with error_desc on a
  // duplicate name/website, checked against every custom account AND the
  // canonical account table. Adds it to the creator's own Accounts-page view
  // immediately.
  create: (input: CustomAccountInput) =>
    req<CustomAccountCreateResult>('post', '/additional-accounts', toForm(input)),

  // PATCH /additional-accounts/{id} (multipart) — only the fields present
  // in `input` are changed. 403 if the caller isn't the creator or an
  // admin, 404 if it no longer exists.
  update: (accountId: string, input: Partial<CustomAccountInput>) =>
    req<CustomAccount>(
      'patch',
      `/additional-accounts/${encodeURIComponent(accountId)}`,
      toForm(input)
    ),

  // DELETE /additional-accounts/{id} — 204. Removes it for every user who
  // had added it, not just the caller. Same 403/404 rules as update.
  delete: (accountId: string) =>
    req<void>('delete', `/additional-accounts/${encodeURIComponent(accountId)}`),

  // POST /additional-accounts/bulk — one attempt per row (from the CSV
  // preview the UI already let the user review/uncheck). Always 200; a bad
  // row is reported in its own result, never blocking the rest.
  bulkCreate: (rows: CustomAccountBulkRow[]) =>
    req<CustomAccountBulkResponse>('post', '/additional-accounts/bulk', { rows }),
};

/**
 * Whether to offer Edit/Delete for a custom account: its creator, or an
 * administrator. isAdmin null = role not resolved yet → hide. Same
 * convention as documents.ts's canManageDocument.
 */
export function canManageCustomAccount(
  account: Pick<CustomAccount, 'is_owner'>,
  isAdmin: boolean | null
): boolean {
  return account.is_owner || isAdmin === true;
}
