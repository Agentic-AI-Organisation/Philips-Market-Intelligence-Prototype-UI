/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Prototype replacement for the real UI's axios instances. Same surface the
 * api modules use (request / get / post / put / patch / delete resolving to
 * `{ data, status }`, rejecting with an axios-shaped error), but every call
 * is answered in-memory by src/mock/ — no network, no tokens.
 */

import { handleMockRequest, type MockService } from '~/mock/server';

export interface MockRequestConfig {
  method?: string;
  url?: string;
  params?: Record<string, unknown>;
  data?: unknown;
  responseType?: string;
  transformResponse?: unknown;
  signal?: AbortSignal;
}

export interface MockResponse<T> {
  data: T;
  status: number;
}

export class MockAPIError extends Error {
  readonly isAxiosError = true;
  constructor(
    message: string,
    public response: { status: number; data: unknown }
  ) {
    super(message);
  }
}

export function isAPIError(error: unknown): error is MockAPIError {
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { isAxiosError?: boolean }).isAxiosError === true
  );
}

function createMockInstance(service: MockService) {
  async function request<T = any>(
    config: MockRequestConfig
  ): Promise<MockResponse<T>> {
    const method = (config.method ?? 'get').toUpperCase();
    const result = await handleMockRequest(service, {
      method,
      url: config.url ?? '/',
      params: config.params ?? {},
      data: config.data,
      signal: config.signal,
    });
    if (result.status >= 400) {
      throw new MockAPIError(
        `Request failed with status code ${result.status}`,
        { status: result.status, data: result.body }
      );
    }
    return { data: result.body as T, status: result.status };
  }

  return {
    request,
    get: <T = any>(url: string, config: MockRequestConfig = {}) =>
      request<T>({ ...config, method: 'get', url }),
    delete: <T = any>(url: string, config: MockRequestConfig = {}) =>
      request<T>({ ...config, method: 'delete', url }),
    post: <T = any>(url: string, data?: unknown, config: MockRequestConfig = {}) =>
      request<T>({ ...config, method: 'post', url, data }),
    put: <T = any>(url: string, data?: unknown, config: MockRequestConfig = {}) =>
      request<T>({ ...config, method: 'put', url, data }),
    patch: <T = any>(url: string, data?: unknown, config: MockRequestConfig = {}) =>
      request<T>({ ...config, method: 'patch', url, data }),
  };
}

export const axiosInstance = createMockInstance('research');
export const chatAxiosInstance = createMockInstance('chat');
