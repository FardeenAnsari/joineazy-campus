/**
 * Zustand auth store persisting JWT session and server-assigned redirectTo.
 * Optimistically renders returning sessions immediately (no blocking white screen waiting for /auth/me)
 * while revalidating in the background; any 401 clears session, invalidates cache, and prompts login.
 */
import { create } from 'zustand';
import { toast } from 'sonner';
import { apiRequest, configureApiAuth } from '@/lib/api';
import { invalidateCache } from '@/lib/queryCache';
import type { RedirectTarget, User } from '@/types';

const STORAGE_KEY = 'joineazy.campus.auth.v2';

interface StoredSession {
  token: string;
  user: User;
  redirectTo: RedirectTarget;
}

/** Fast client-side JWT expiry check for UX only; backend verifies signature on every request. */
function isJwtExpiredLocally(token: string): boolean {
  const parts = token.split('.');
  if (parts.length !== 3) return false; // Let server reject malformed tokens so 401 toast fires.
  try {
    const payload = JSON.parse(atob(parts[1]!.replace(/-/g, '+').replace(/_/g, '/'))) as {
      exp?: number;
    };
    return typeof payload.exp === 'number' && payload.exp * 1000 < Date.now();
  } catch {
    return false;
  }
}

function readStoredSession(): StoredSession | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredSession;
    if (!parsed?.token || !parsed?.user?.id || !parsed?.redirectTo) return null;
    if (isJwtExpiredLocally(parsed.token)) {
      localStorage.removeItem(STORAGE_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

interface AuthState {
  token: string | null;
  user: User | null;
  redirectTo: RedirectTarget | null;
  expiredReturnPath: string | null;
  initializing: boolean;
  setSession: (token: string, user: User, redirectTo: RedirectTarget) => void;
  clearSession: (returnPath?: string) => void;
  consumeReturnPath: () => string | null;
  hydrate: () => Promise<void>;
}

const initial = readStoredSession();

export const useAuthStore = create<AuthState>((set, get) => ({
  token: initial?.token ?? null,
  user: initial?.user ?? null,
  redirectTo: initial?.redirectTo ?? null,
  expiredReturnPath: null,
  // Never block first paint when a valid local session exists; revalidate /auth/me quietly.
  initializing: false,

  setSession(token, user, redirectTo) {
    invalidateCache();
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ token, user, redirectTo }));
    } catch {
      // Ignore storage quota/privacy-mode errors gracefully.
    }
    set({ token, user, redirectTo, expiredReturnPath: null, initializing: false });
  },

  clearSession(returnPath) {
    invalidateCache();
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore storage errors.
    }
    set({
      token: null,
      user: null,
      redirectTo: null,
      expiredReturnPath: returnPath ?? null,
      initializing: false,
    });
  },

  consumeReturnPath() {
    const current = get().expiredReturnPath;
    if (current) set({ expiredReturnPath: null });
    return current;
  },

  async hydrate() {
    const token = get().token;
    if (!token) return;
    try {
      const res = await apiRequest<{ user: User; redirectTo: RedirectTarget }>('/auth/me');
      // Only trigger a store write if identity or redirectTo actually changed.
      const cur = get();
      if (
        !cur.user ||
        cur.user.id !== res.user.id ||
        cur.user.fullName !== res.user.fullName ||
        cur.user.role !== res.user.role ||
        cur.redirectTo !== res.redirectTo
      ) {
        set({ user: res.user, redirectTo: res.redirectTo });
      }
      try {
        localStorage.setItem(
          STORAGE_KEY,
          JSON.stringify({ token, user: res.user, redirectTo: res.redirectTo })
        );
      } catch {
        // Ignore storage errors.
      }
    } catch {
      // apiRequest handles 401 expiry redirect + toast; ignore offline blips silently if cached.
    }
  },
}));

let lastExpiryNotice = 0;

configureApiAuth(
  () => useAuthStore.getState().token,
  () => {
    const state = useAuthStore.getState();
    if (!state.token) return;
    const currentPath =
      typeof window !== 'undefined' ? window.location.pathname + window.location.search : '';
    const safeReturn =
      currentPath && currentPath !== '/login' && currentPath !== '/register'
        ? currentPath
        : undefined;
    state.clearSession(safeReturn);
    const now = Date.now();
    if (now - lastExpiryNotice > 1500) {
      lastExpiryNotice = now;
      toast.error('Your session expired. Sign in again to continue.', { id: 'session-expired' });
    }
  }
);
