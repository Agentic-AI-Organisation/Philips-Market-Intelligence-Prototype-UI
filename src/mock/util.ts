/**
 * Small helpers shared by the mock handler modules.
 */

import { prototypeIsAdmin } from '~/prototype/roles';
import { PROTOTYPE_USER } from '~/prototype/roles';

import { reply, type MockRequest } from './server';

export const CURRENT_USER = PROTOTYPE_USER.username;

const DAY_MS = 24 * 60 * 60 * 1000;

/** research-api's admin routers 401 without acc_int.admin — same here. */
export function requireAdmin() {
  if (!prototypeIsAdmin()) {
    throw reply(401, { detail: 'Missing required role: acc_int.admin' });
  }
}

/** Stable 32-bit hash of a string (FNV-1a). */
export function hash(input: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Deterministic pick from a list, keyed by a seed string. */
export function pick<T>(list: readonly T[], seed: string): T {
  return list[hash(seed) % list.length];
}

/** Deterministic integer in [min, max], keyed by a seed string. */
export function intBetween(min: number, max: number, seed: string): number {
  return min + (hash(seed) % (max - min + 1));
}

export function nowIso(): string {
  return new Date().toISOString();
}

/** ISO timestamp `days` (fractional allowed) before now. */
export function daysAgoIso(days: number): string {
  return new Date(Date.now() - days * DAY_MS).toISOString();
}

/** YYYY-MM-DD `days` before now. */
export function daysAgoDate(days: number): string {
  return daysAgoIso(days).slice(0, 10);
}

export function uuid(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Request body as a plain object ({} for anything else). */
export function bodyOf(req: MockRequest): Record<string, unknown> {
  const b = req.body;
  return b && typeof b === 'object' && !Array.isArray(b)
    ? (b as Record<string, unknown>)
    : {};
}

/** First value of a query param (repeated params arrive as arrays). */
export function queryOne(req: MockRequest, key: string): string | undefined {
  const v = req.query[key];
  if (Array.isArray(v)) return v[0];
  return v;
}

/** Every value of a (possibly repeated) query param. */
export function queryAll(req: MockRequest, key: string): string[] {
  const v = req.query[key];
  if (v === undefined) return [];
  return Array.isArray(v) ? v : [v];
}

export function queryInt(
  req: MockRequest,
  key: string,
  fallback: number
): number {
  const raw = queryOne(req, key);
  if (raw === undefined || raw === '') return fallback;
  const n = Number(raw);
  return Number.isFinite(n) ? Math.trunc(n) : fallback;
}

export function queryBool(req: MockRequest, key: string): boolean | undefined {
  const raw = queryOne(req, key);
  if (raw === undefined || raw === '') return undefined;
  return raw === 'true' || raw === '1';
}

/** FastAPI-style 422 body. */
export function unprocessable(msg: string, loc: string[] = ['body']) {
  return reply(422, { detail: [{ loc, msg, type: 'value_error' }] });
}

export function trimmedString(value: unknown): string | undefined {
  return typeof value === 'string' ? value.trim() : undefined;
}

/** research-api's own error body: { error_code, error_desc }. */
export function apiError(status: number, errorCode: number, desc: string) {
  return reply(status, { error_code: errorCode, error_desc: desc, correlation_id: uuid() });
}

/**
 * research-api's AccountNotFound (404, error_code 4042): the same answer for
 * an unknown account and for one outside the caller's territory.
 */
export function accountNotFound(accountId: string) {
  return apiError(404, 4042, `Account ${accountId} not found`);
}
