/**
 * Grapheme-safe user Avatar primitive with fixed sizing to prevent flex squishing.
 */
import { cn } from '@/lib/utils';
import { getInitials } from '@/lib/format';

export function Avatar({
  name,
  color = '#2A8C6A',
  size = 'md',
  className,
}: {
  name: string;
  color?: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}) {
  const sizeClass =
    size === 'sm' ? 'h-7 w-7 text-[11px]' : size === 'lg' ? 'h-10 w-10 text-sm' : 'h-8 w-8 text-xs';

  return (
    <span
      aria-hidden="true"
      title={name}
      style={{ backgroundColor: color }}
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-full font-display font-semibold text-[var(--ink-on-dark)] ring-1 ring-black/10 select-none',
        sizeClass,
        className
      )}
    >
      {getInitials(name)}
    </span>
  );
}
