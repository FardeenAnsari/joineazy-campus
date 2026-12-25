/**
 * GPU-composited Progress bar using CSS transform: scaleX (zero Motion runtime needed).
 * Keeps vendor-motion completely out of student and professor workspace chunks.
 */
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
        ? 'bg-[var(--mineral-teal)]'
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
        'relative h-[6px] w-full overflow-hidden rounded-full',
        dark ? 'bg-[var(--spruce-track)]' : 'bg-[var(--surface-subtle)]',
        className
      )}
    >
      <div
        style={{ transform: `scaleX(${clamped / 100})`, transformOrigin: 'left center' }}
        className={cn(
          'h-full w-full rounded-full transition-transform duration-300 ease-[var(--ease-out)]',
          fillClass
        )}
      />
    </div>
  );
}
