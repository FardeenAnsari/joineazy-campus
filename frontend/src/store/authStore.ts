/**
 * Zustand auth store persisting JWT session and server-assigned redirectTo.
 * On mid-session 401 responses, clears session, remembers return path, and triggers one toast.
 */
import { create } from 'zustand';
import { toast } from 'sonner';
import { apiRequest, configureApiAuth } from '@/lib/api';
import type { RedirectTarget, User } from '@/types';

const STORAGE_KEY = 'joineazy.campus.auth.v2';

interface StoredSession {
  token: string;
  user: User;
  redirectTo: RedirectTarget;
}

function readStoredSession(): StoredSession | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredSession;
    if (!parsed?.token || !parsed?.user?.id || !parsed?.redirectTo) return null;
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
  initializing: Boolean(initial?.token),

  setSession(token, user, redirectTo) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ token, user, redirectTo }));
    } catch {
      // Ignore storage quota/privacy-mode errors gracefully.
    }
    set({ token, user, redirectTo, expiredReturnPath: null, initializing: false });
  },

  clearSession(returnPath) {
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
    if (!token) {
      set({ initializing: false });
      return;
    }
    try {
      const res = await apiRequest<{ user: User; redirectTo: RedirectTarget }>('/auth/me');
      set({ user: res.user, redirectTo: res.redirectTo, initializing: false });
      try {
        localStorage.setItem(
          STORAGE_KEY,
          JSON.stringify({ token, user: res.user, redirectTo: res.redirectTo })
        );
      } catch {
        // Ignore storage errors.
      }
    } catch {
      get().clearSession();
    }
  },
}));

// Guard duplicate expiry toasts when concurrent requests receive 401 simultaneously.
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
