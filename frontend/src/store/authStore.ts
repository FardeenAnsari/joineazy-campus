/**
 * Lightweight Zustand auth store persisting the JWT session with schema versioning.
 */
import { create } from 'zustand';
import { apiRequest, configureApiAuth } from '@/lib/api';
import type { User } from '@/types';

const STORAGE_KEY = 'joineazy.campus.auth.v1';

interface StoredSession {
  token: string;
  user: User;
}

function readStoredSession(): StoredSession | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredSession;
    if (!parsed?.token || !parsed?.user?.id) return null;
    return parsed;
  } catch {
    return null;
  }
}

interface AuthState {
  token: string | null;
  user: User | null;
  initializing: boolean;
  setSession: (token: string, user: User) => void;
  clearSession: () => void;
  hydrate: () => Promise<void>;
}

const initial = readStoredSession();

export const useAuthStore = create<AuthState>((set, get) => ({
  token: initial?.token ?? null,
  user: initial?.user ?? null,
  initializing: Boolean(initial?.token),

  setSession(token, user) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ token, user }));
    } catch {
      // Ignore storage quota/privacy-mode errors gracefully.
    }
    set({ token, user, initializing: false });
  },

  clearSession() {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore storage errors.
    }
    set({ token: null, user: null, initializing: false });
  },

  async hydrate() {
    const token = get().token;
    if (!token) {
      set({ initializing: false });
      return;
    }
    try {
      const res = await apiRequest<{ user: User }>('/auth/me');
      set({ user: res.user, initializing: false });
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify({ token, user: res.user }));
      } catch {
        // Ignore storage errors.
      }
    } catch {
      get().clearSession();
    }
  },
}));

configureApiAuth(
  () => useAuthStore.getState().token,
  () => useAuthStore.getState().clearSession()
);
