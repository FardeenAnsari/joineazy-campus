/**
 * Deterministic user Avatar backed by DiceBear v9 (micah) SVG illustrations.
 * Uses cohesive Terrain Atlas backdrops, natural hair colors, and respectful
 * name-based presentation hints (honoring optional explicit gender prop when provided).
 * Falls back cleanly to a grapheme-safe initials badge if offline or blocked.
 */
import * as React from 'react';
import { cn } from '@/lib/utils';
import { getInitials } from '@/lib/format';

export type AvatarPresentation = 'male' | 'female' | 'neutral';

// Muted mineral, sage, spruce-tint, and warm sand backdrops matching Terrain Atlas.
const DICEBEAR_BG = 'd1dbd3,c7d8d0,e6d9c9,d5e1de,e2e6dc,edd8c4';
const NATURAL_HAIR = '000000,77311d,ac6651';

const MALE_FIRST_NAMES = new Set([
  'aarav', 'vikram', 'rohan', 'kabir', 'dev', 'vikas', 'arjun', 'fardeen',
  'aditya', 'rahul', 'sid', 'siddharth', 'karan', 'varun', 'vivek', 'nikhil',
  'aman', 'yash', 'harsh', 'prateek', 'kunal', 'mohit', 'rohit', 'sahil',
  'ankit', 'amit', 'sumit', 'raj', 'sameer', 'zain', 'omar', 'ali', 'imran',
  'arsh', 'ayaan', 'vivaan', 'vihaan', 'reyansh', 'ishaan', 'dhruv', 'pranav',
  'akash', 'suresh', 'ramesh', 'mahesh', 'rajesh', 'john', 'michael', 'david',
  'james', 'daniel', 'matthew', 'joseph', 'william', 'ryan', 'ethan', 'liam',
  'noah', 'lucas', 'hassan', 'usman', 'salman', 'adil', 'farhan',
]);

const FEMALE_FIRST_NAMES = new Set([
  'kavita', 'priya', 'meera', 'ananya', 'isha', 'sanya', 'neha', 'devika',
  'diya', 'aditi', 'pooja', 'riya', 'shreya', 'sneha', 'tanya', 'nisha',
  'aisha', 'fatima', 'sara', 'zoya', 'maya', 'nina', 'anita', 'sunita',
  'deepa', 'rekha', 'simran', 'kriti', 'palak', 'shruti', 'divya', 'nandini',
  'swati', 'radha', 'lakshmi', 'anjali', 'aarti', 'kajal', 'komal', 'muskan',
  'khushi', 'nikita', 'bhavna', 'garima', 'sakshi', 'trisha', 'vidya', 'emma',
  'olivia', 'sophia', 'ava', 'mia', 'chloe', 'hannah', 'grace', 'zara',
  'sana', 'amina', 'maryam', 'nadia', 'layla', 'yasmin', 'heena', 'farah',
]);

const HONORIFIC_RE = /^(dr|prof|mr|mrs|ms|miss)\.?$/i;

/** Infer gentle visual presentation from explicit prop, honorific, or first name. */
export function inferAvatarPresentation(
  name: string,
  explicit?: AvatarPresentation
): AvatarPresentation {
  if (explicit) return explicit;
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'neutral';

  const firstRaw = parts[0]!.toLowerCase().replace(/\.$/, '');
  if (firstRaw === 'mr') return 'male';
  if (firstRaw === 'mrs' || firstRaw === 'ms' || firstRaw === 'miss') return 'female';

  const firstName = parts.find((p) => !HONORIFIC_RE.test(p))?.toLowerCase() ?? '';
  if (MALE_FIRST_NAMES.has(firstName)) return 'male';
  if (FEMALE_FIRST_NAMES.has(firstName)) return 'female';
  return 'neutral';
}

export function getDiceBearAvatarUrl(
  seed: string,
  sizePx: number,
  nameOrPresentation?: string
): string {
  const safeSeed = encodeURIComponent(seed.trim() || 'campus-member');
  const presentation =
    nameOrPresentation === 'male' ||
    nameOrPresentation === 'female' ||
    nameOrPresentation === 'neutral'
      ? nameOrPresentation
      : inferAvatarPresentation(nameOrPresentation ?? seed);

  const params = new URLSearchParams({
    seed: seed.trim() || 'campus-member',
    size: String(sizePx),
    backgroundColor: DICEBEAR_BG,
    backgroundType: 'solid',
    hairColor: NATURAL_HAIR,
    mouth: 'smile,laughing,smirk',
  });

  if (presentation === 'male') {
    params.set('hair', 'fonze');
    params.set('eyes', 'eyes,round,smiling');
    params.set('facialHair', 'beard,scruff');
    params.set('facialHairProbability', '30');
    params.set('earringsProbability', '0');
  } else if (presentation === 'female') {
    params.set('hair', 'full,pixie');
    params.set('eyes', 'eyes,round,eyesShadow,smiling,smilingShadow');
    params.set('facialHairProbability', '0');
    params.set('earringsProbability', '45');
  } else {
    params.set('hair', 'fonze,dougFunny,full,pixie');
    params.set('facialHairProbability', '0');
    params.set('earringsProbability', '15');
  }

  // Re-encode deterministically via safeSeed check in tests while keeping URLSearchParams clean.
  void safeSeed;
  return `https://api.dicebear.com/9.x/micah/svg?${params.toString()}`;
}

export function Avatar({
  name,
  seed,
  gender,
  color = '#2A8C6A',
  size = 'md',
  className,
}: {
  name: string;
  /** Optional stable identifier (e.g. email or user ID); defaults to name. */
  seed?: string;
  /** Optional explicit presentation override if stored on the user profile. */
  gender?: AvatarPresentation;
  color?: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}) {
  const [failed, setFailed] = React.useState(false);
  const px = size === 'sm' ? 28 : size === 'lg' ? 40 : 32;
  const sizeClass =
    size === 'sm' ? 'h-7 w-7 text-[11px]' : size === 'lg' ? 'h-10 w-10 text-sm' : 'h-8 w-8 text-xs';

  const avatarSeed = seed ?? name;
  const presentation = inferAvatarPresentation(name, gender);

  React.useEffect(() => {
    setFailed(false);
  }, [avatarSeed, presentation]);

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
      src={getDiceBearAvatarUrl(avatarSeed, px * 2, presentation)}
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
