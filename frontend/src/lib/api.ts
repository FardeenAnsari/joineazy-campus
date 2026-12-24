/**
 * Typed HTTP API client with Bearer JWT attachment, structured error parsing,
 * ETag conditional polling support, and centralized 401 session expiry handling.
 */
const API_BASE = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') || '/api';

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: Record<string, string[]>;

  constructor(status: number, message: string, code = 'API_ERROR', details?: Record<string, string[]>) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

let getTokenFn: () => string | null = () => null;
let onUnauthorizedFn: () => void = () => {};

export function configureApiAuth(getToken: () => string | null, onUnauthorized: () => void) {
  getTokenFn = getToken;
  onUnauthorizedFn = onUnauthorized;
}

export interface ApiMetaResult<T> {
  status: number;
  notModified: boolean;
  etag: string | null;
  data: T | null;
}

async function rawFetch(path: string, options: RequestInit & { bodyJson?: unknown } = {}): Promise<Response> {
  const { bodyJson, headers, ...rest } = options;
  const token = getTokenFn();

  const requestHeaders = new Headers(headers);
  if (bodyJson !== undefined) {
    requestHeaders.set('Content-Type', 'application/json');
  }
  if (token) {
    requestHeaders.set('Authorization', `Bearer ${token}`);
  }

  try {
    return await fetch(`${API_BASE}${path}`, {
      ...rest,
      headers: requestHeaders,
      body: bodyJson !== undefined ? JSON.stringify(bodyJson) : rest.body,
    });
  } catch {
    throw new ApiError(0, 'Could not reach the server. Check your connection and try again.', 'NETWORK_ERROR');
  }
}

function handleErrorResponse(path: string, response: Response, data: Record<string, unknown> | null): never {
  const errObj = (data?.error as { message?: string; code?: string; details?: Record<string, string[]> }) ?? {};
  if (response.status === 401 && path !== '/auth/login' && path !== '/auth/register') {
    onUnauthorizedFn();
  }
  throw new ApiError(
    response.status,
    errObj.message || `Request failed (${response.status}).`,
    errObj.code || 'API_ERROR',
    errObj.details
  );
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit & { bodyJson?: unknown } = {}
): Promise<T> {
  const response = await rawFetch(path, options);
  const text = await response.text();
  let data: Record<string, unknown> | null = null;
  if (text) {
    try {
      data = JSON.parse(text) as Record<string, unknown>;
    } catch {
      data = null;
    }
  }
  if (!response.ok) {
    handleErrorResponse(path, response, data);
  }
  return (data ?? {}) as T;
}

/** Conditional GET helper returning 304 Not Modified cleanly when ETag matches. */
export async function apiPollWithEtag<T>(
  path: string,
  etag: string | null,
  signal?: AbortSignal
): Promise<ApiMetaResult<T>> {
  const headers: Record<string, string> = {};
  if (etag) headers['If-None-Match'] = etag;

  const response = await rawFetch(path, { headers, signal });
  if (response.status === 304) {
    return {
      status: 304,
      notModified: true,
      etag: response.headers.get('ETag') ?? etag,
      data: null,
    };
  }

  const text = await response.text();
  let data: Record<string, unknown> | null = null;
  if (text) {
    try {
      data = JSON.parse(text) as Record<string, unknown>;
    } catch {
      data = null;
    }
  }
  if (!response.ok) {
    handleErrorResponse(path, response, data);
  }

  return {
    status: response.status,
    notModified: false,
    etag: response.headers.get('ETag'),
    data: (data ?? {}) as T,
  };
}
