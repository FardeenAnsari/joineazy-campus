/**
 * Signature Moment #4: Ink-stamp completion check.
 * Draws the SVG check path along stroke-dashoffset (~280ms) followed by a single
 * scale overshoot (0.9 -> 1.04 -> 1) on the ring. Fires light haptic on supporting phones
 * and invokes onSettled after the stamp lands so success toasts never precede the visual cue.
 */
import * as React from 'react';
import { prefersReducedMotion } from '@/lib/viewTransition';
import { cn } from '@/lib/utils';

export function InkStamp({
  animateKey = 0,
  onSettled,
  size = 44,
  className,
}: {
  animateKey?: number;
  onSettled?: () => void;
  size?: number;
  className?: string;
}) {
  const settledRef = React.useRef(onSettled);
  settledRef.current = onSettled;

  React.useEffect(() => {
    if (animateKey <= 0) return;
    const reduced = prefersReducedMotion();
    if (!reduced && typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate(12);
      } catch {
        // Ignore vibrate denials silently.
      }
    }
    const timer = window.setTimeout(
      () => settledRef.current?.(),
      reduced ? 10 : 340
    );
    return () => window.clearTimeout(timer);
  }, [animateKey]);

  return (
    <span
      key={animateKey}
      aria-hidden="true"
      style={{ width: size, height: size }}
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-full border-2 border-[var(--success)] bg-[var(--success-soft)] text-[var(--success)]',
        animateKey > 0 && 'stamp-ring-pop',
        className
      )}
    >
      <svg
        viewBox="0 0 24 24"
        width={Math.round(size * 0.56)}
        height={Math.round(size * 0.56)}
        fill="none"
      >
        <path
          d="M5 12.5 L9.8 17.2 L19 7.8"
          pathLength={1}
          stroke="currentColor"
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={animateKey > 0 ? 'stamp-draw' : undefined}
        />
      </svg>
    </span>
  );
}
