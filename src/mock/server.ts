/**
 * Tiny in-memory "backend" for the prototype. src/utils/apiClient.ts sends
 * every research-api / chatquery-api call here instead of over the network.
 *
 * Handlers are registered per service with an Express-style path pattern
 * (`/accounts/:accountId/research/:areaId`). A handler returns either a plain
 * body (→ 200) or `reply(status, body)`. Throwing `reply(...)` also works.
 * State lives in module-level variables, so it survives route changes and
 * resets on a full page reload.
 */

export type MockService = 'research' | 'chat';

export interface MockRequest {
  method: string;
  url: string;
  path: string;
  params: Record<string, string>;
  query: Record<string, string | string[]>;
  body: unknown;
  /** Request headers, names lower-cased. */
  headers: Record<string, string>;
  signal?: AbortSignal;
}

export interface MockReply {
  __mockReply: true;
  status: number;
  body: unknown;
}

export function reply(status: number, body: unknown = null): MockReply {
  return { __mockReply: true, status, body };
}

export function notFound(detail = 'Not found'): MockReply {
  return reply(404, { detail });
}

type Handler = (req: MockRequest) => unknown | Promise<unknown>;

interface Route {
  method: string;
  regex: RegExp;
  keys: string[];
  handler: Handler;
  delayMs?: number;
}

const routes: Record<MockService, Route[]> = { research: [], chat: [] };

function compile(pattern: string): { regex: RegExp; keys: string[] } {
  const keys: string[] = [];
  const source = pattern
    .split('/')
    .map((segment) => {
      if (segment.startsWith(':')) {
        keys.push(segment.slice(1));
        return '([^/]+)';
      }
      return segment.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    })
    .join('/');
  return { regex: new RegExp(`^${source}/?$`), keys };
}

export function route(
  service: MockService,
  method: string,
  pattern: string,
  handler: Handler,
  options: { delayMs?: number } = {}
) {
  const { regex, keys } = compile(pattern);
  routes[service].push({
    method: method.toUpperCase(),
    regex,
    keys,
    handler,
    delayMs: options.delayMs,
  });
}

const DEFAULT_DELAY_MS = 250;

function wait(ms: number, signal?: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener('abort', () => {
      clearTimeout(timer);
      const error = new Error('canceled');
      error.name = 'CanceledError';
      reject(error);
    });
  });
}

function parseQuery(
  search: string,
  extra: Record<string, unknown>
): Record<string, string | string[]> {
  const query: Record<string, string | string[]> = {};
  const add = (key: string, value: string) => {
    const existing = query[key];
    if (existing === undefined) query[key] = value;
    else if (Array.isArray(existing)) existing.push(value);
    else query[key] = [existing, value];
  };
  new URLSearchParams(search).forEach((value, key) => add(key, value));
  for (const [key, value] of Object.entries(extra)) {
    if (value === undefined || value === null) continue;
    if (Array.isArray(value)) value.forEach((v) => add(key, String(v)));
    else add(key, String(value));
  }
  return query;
}

let registration: Promise<unknown> | null = null;

export async function handleMockRequest(
  service: MockService,
  input: {
    method: string;
    url: string;
    params: Record<string, unknown>;
    data: unknown;
    signal?: AbortSignal;
    headers?: Record<string, string>;
  }
): Promise<{ status: number; body: unknown }> {
  // Lazy import keeps the handler modules (and their seed data) out of the
  // module graph until the first API call. Every request awaits the same
  // promise, so calls fired in parallel on page load all wait for
  // registration instead of falling through to "no handler".
  registration ??= import('./handlers');
  await registration;

  const [pathPart, searchPart = ''] = input.url.split('?');
  const path = decodeURI(pathPart);
  const query = parseQuery(searchPart, input.params);
  const headers: Record<string, string> = {};
  for (const [k, v] of Object.entries(input.headers ?? {})) headers[k.toLowerCase()] = v;
  let body = input.data;
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body);
    } catch {
      // leave as string
    }
  }

  for (const r of routes[service]) {
    if (r.method !== input.method) continue;
    const match = pathPart.match(r.regex);
    if (!match) continue;
    const params: Record<string, string> = {};
    r.keys.forEach((key, i) => {
      params[key] = decodeURIComponent(match[i + 1]);
    });
    await wait(r.delayMs ?? DEFAULT_DELAY_MS, input.signal);
    try {
      const result = await r.handler({
        method: input.method,
        url: input.url,
        path,
        params,
        query,
        body,
        headers,
        signal: input.signal,
      });
      if (result && typeof result === 'object' && '__mockReply' in result) {
        const { status, body: replyBody } = result as MockReply;
        return { status, body: replyBody };
      }
      return {
        status: 200,
        body: result === undefined ? null : structuredClone(result),
      };
    } catch (error) {
      if (error && typeof error === 'object' && '__mockReply' in error) {
        const { status, body: replyBody } = error as MockReply;
        return { status, body: replyBody };
      }
      throw error;
    }
  }

  console.warn(`[mock] no handler for ${service} ${input.method} ${input.url}`);
  return { status: 404, body: { detail: `Mock: no handler for ${input.method} ${path}` } };
}
