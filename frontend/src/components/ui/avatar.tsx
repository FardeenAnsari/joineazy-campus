/**
 * Deterministic user Avatar backed by DiceBear v9 (notionists-neutral) SVG illustrations
 * with cohesive Terrain Atlas backgrounds and zero-CLS fixed dimensions.
 * Falls back cleanly to a grapheme-safe initials badge if offline or blocked.
 */
import * as React from 'react';
import { cn } from '@/lib/utils';
import { getInitials } from '@/lib/format';

// Muted mineral, sage, spruce-tint, and warm sand backdrops matching Terrain Atlas.
const DICEBEAR_BG = 'd1dbd3,c7d8d0,e6d9c9,d5e1de,e2e6dc,edd8c4';

export function getDiceBearAvatarUrl(seed: string, sizePx: number): string {
  const safeSeed = encodeURIComponent(seed.trim() || 'campus-member');
  return `https://api.dicebear.com/9.x/notionists-neutral/svg?seed=${safeSeed}&size=${sizePx}&backgroundColor=${DICEBEAR_BG}&backgroundType=solid`;
}

export function Avatar({
  name,
  seed,
  color = '#2A8C6A',
  size = 'md',
  className,
}: {
  name: string;
  /** Optional stable identifier (e.g. email or user ID); defaults to name. */
  seed?: string;
  color?: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}) {
  const [failed, setFailed] = React.useState(false);
  const px = size === 'sm' ? 28 : size === 'lg' ? 40 : 32;
  const sizeClass =
    size === 'sm' ? 'h-7 w-7 text-[11px]' : size === 'lg' ? 'h-10 w-10 text-sm' : 'h-8 w-8 text-xs';

  const avatarSeed = seed ?? name;

  React.useEffect(() => {
    setFailed(false);
  }, [avatarSeed]);

  if (failed) {
    return (
      <span
        aria-hidden="true"
        title={name}
        style={{ backgroundColor: color }}
        className={cn(
          'inline-flex shrink-0 items-center justify-center rounded-full font-display font-medium text-[var(--ink-on-dark)] ring-1 ring-black/10 select-none',
          sizeClass,
          className
        )}
      >
        {getInitials(name)}
      </span>
    );
  }

  return (
    <img
      src={getDiceBearAvatarUrl(avatarSeed, px * 2)}
      alt=""
      aria-hidden="true"
      title={name}
      width={px}
      height={px}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      style={{ backgroundColor: color }}
      className={cn(
        'inline-block shrink-0 rounded-full object-cover ring-1 ring-black/10 select-none',
        sizeClass,
        className
      )}
    />
  );
}
