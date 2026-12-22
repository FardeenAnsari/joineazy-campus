/**
 * GPU-composited Progress bar (animates transform: scaleX rather than layout width).
 * Inspired by Watermelon UI's Progress pattern with Animate UI / Motion spring timing.
 */
import { motion } from 'motion/react';
import { EASE_OUT } from '@/components/motion/MotionPrimitives';
import { cn } from '@/lib/utils';

export function ProgressBar({
  value,
  tone = 'emerald',
  dark = false,
  className,
  label,
}: {
  value: number;
  tone?: 'emerald' | 'amber' | 'teal';
  dark?: boolean;
  className?: string;
  label?: string;
}) {
  const clamped = Math.max(0, Math.min(100, Number.isFinite(value) ? value : 0));
  const fillClass =
    tone === 'amber'
      ? 'bg-[var(--amber)]'
      : tone === 'teal'
        ? 'bg-[var(--teal)]'
        : dark
          ? 'bg-[var(--success-dark)]'
          : 'bg-[var(--success)]';

  return (
    <div
      role="progressbar"
      aria-valuenow={Math.round(clamped)}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={label}
      className={cn(
        'relative h-2 w-full overflow-hidden rounded-full',
        dark ? 'bg-[var(--spruce-track)]' : 'bg-[var(--surface-subtle)]',
        className
      )}
    >
      <motion.div
        initial={{ transform: 'scaleX(0)' }}
        animate={{ transform: `scaleX(${clamped / 100})` }}
        transition={{ duration: 0.35, ease: EASE_OUT }}
        style={{ transformOrigin: 'left center' }}
        className={cn('h-full w-full rounded-full', fillClass)}
      />
    </div>
  );
}
