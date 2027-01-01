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
  headers?: Record<string, string>;
  /** Called with 100% once the mock has "received" the body (uploads). */
  onUploadProgress?: (event: { loaded: number; total?: number }) => void;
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
    if (config.onUploadProgress && config.data instanceof FormData) {
      // No real network: report the upload in a few steps so progress bars move.
      const total = 100;
      for (const loaded of [20, 55, 85, 100]) {
        config.onUploadProgress({ loaded, total });
        await new Promise((resolve) => setTimeout(resolve, 120));
      }
    }
    const result = await handleMockRequest(service, {
      method,
      url: config.url ?? '/',
      params: config.params ?? {},
      data: config.data,
      signal: config.signal,
      headers: config.headers,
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
