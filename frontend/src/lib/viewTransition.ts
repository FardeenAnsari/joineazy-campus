/**
 * Lightweight View Transitions API helper for Card-to-Page unfold navigation.
 * Gracefully falls back to instant navigation when unsupported or under prefers-reduced-motion.
 */
import type { NavigateFunction, NavigateOptions } from 'react-router-dom';

type DocumentWithTransition = Document & {
  startViewTransition?: (updateCallback: () => void) => { finished: Promise<void> };
};

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function navigateWithTransition(
  navigate: NavigateFunction,
  to: string,
  options?: NavigateOptions
): void {
  const doc = document as DocumentWithTransition;
  if (typeof doc.startViewTransition !== 'function' || prefersReducedMotion()) {
    navigate(to, options);
    return;
  }
  try {
    doc.startViewTransition(() => {
      navigate(to, options);
    });
  } catch {
    navigate(to, options);
  }
}

/** Deterministic integer hash from an ID string for reproducible course contour tiles. */
export function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}
