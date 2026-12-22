/**
 * Typed HTTP API client with Bearer JWT attachment, structured error parsing, and 401 session hook.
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

export async function apiRequest<T>(
  path: string,
  options: RequestInit & { bodyJson?: unknown } = {}
): Promise<T> {
  const { bodyJson, headers, ...rest } = options;
  const token = getTokenFn();

  const requestHeaders = new Headers(headers);
  if (bodyJson !== undefined) {
    requestHeaders.set('Content-Type', 'application/json');
  }
  if (token) {
    requestHeaders.set('Authorization', `Bearer ${token}`);
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      ...rest,
      headers: requestHeaders,
      body: bodyJson !== undefined ? JSON.stringify(bodyJson) : rest.body,
    });
  } catch {
    throw new ApiError(0, 'Could not reach the server. Check that the backend API is running.', 'NETWORK_ERROR');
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

  return (data ?? {}) as T;
}
