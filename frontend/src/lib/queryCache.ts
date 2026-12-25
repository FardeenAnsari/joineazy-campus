/**
 * Lightweight zero-dependency in-memory SWR cache with in-flight request deduplication.
 * Makes back/forward and repeated route transitions render immediately from fresh data
 * while silently revalidating in the background. Cleared cleanly on sign-out/401.
 */
import { apiRequest } from './api';

interface CacheEntry<T = unknown> {
  data: T;
  updatedAt: number;
}

const cache = new Map<string, CacheEntry>();
const inflight = new Map<string, Promise<unknown>>();
const DEFAULT_STALE_MS = 30_000;

export function getCached<T>(key: string): T | null {
  const entry = cache.get(key);
  return entry ? (entry.data as T) : null;
}

export function isFresh(key: string, staleMs = DEFAULT_STALE_MS): boolean {
  const entry = cache.get(key);
  return Boolean(entry && Date.now() - entry.updatedAt < staleMs);
}

export function setCached<T>(key: string, data: T): void {
  cache.set(key, { data, updatedAt: Date.now() });
}

export function invalidateCache(prefix?: string): void {
  if (!prefix) {
    cache.clear();
    return;
  }
  for (const key of cache.keys()) {
    if (key.startsWith(prefix)) cache.delete(key);
  }
}

/**
 * Fetch JSON with deduplication of concurrent identical GET requests and optional SWR caching.
 * Mutations should call `invalidateCache(prefix)` so subsequent reads stay accurate.
 */
export async function fetchCached<T>(path: string, { force = false } = {}): Promise<T> {
  if (!force && inflight.has(path)) {
    return inflight.get(path) as Promise<T>;
  }
  const promise = apiRequest<T>(path)
    .then((data) => {
      setCached(path, data);
      return data;
    })
    .finally(() => {
      inflight.delete(path);
    });
  inflight.set(path, promise);
  return promise;
}
