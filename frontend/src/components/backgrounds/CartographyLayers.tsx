/**
 * Layered architectural cartography and topographic background primitives.
 * Provides lightweight inline SVG dot/grid/contour layers. The heavy interactive WebGL
 * AuthTopographyCanvas lives in its own lazy-loaded module so workspace routes skip it.
 */
import * as React from 'react';
import { cn } from '@/lib/utils';

/** Magic UI-style radial-masked dot matrix SVG pattern. */
export function DotMatrixPattern({
  className,
  color = 'currentColor',
  spacing = 24,
  radius = 1,
}: {
  className?: string;
  color?: string;
  spacing?: number;
  radius?: number;
}) {
  const id = React.useId().replace(/:/g, '');
  return (
    <svg
      aria-hidden="true"
      className={cn('pointer-events-none absolute inset-0 h-full w-full', className)}
    >
      <defs>
        <pattern id={`dot-${id}`} width={spacing} height={spacing} patternUnits="userSpaceOnUse">
          <circle cx={radius + 1} cy={radius + 1} r={radius} fill={color} />
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill={`url(#dot-${id})`} />
    </svg>
  );
}

/** Fine architectural coordinate grid SVG pattern. */
export function ArchitecturalGridPattern({
  className,
  color = 'currentColor',
  size = 64,
}: {
  className?: string;
  color?: string;
  size?: number;
}) {
  const id = React.useId().replace(/:/g, '');
  return (
    <svg
      aria-hidden="true"
      className={cn('pointer-events-none absolute inset-0 h-full w-full', className)}
    >
      <defs>
        <pattern id={`grid-${id}`} width={size} height={size} patternUnits="userSpaceOnUse">
          <path d={`M ${size} 0 L 0 0 0 ${size}`} fill="none" stroke={color} strokeWidth="0.75" />
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill={`url(#grid-${id})`} />
    </svg>
  );
}

/**
 * Restrained grey-green contour + dot mask anchored to the edge of workspace page headers.
 * Leaves table rows and dense content surfaces completely clean and readable.
 */
export function WorkspaceHeaderContours({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn('pointer-events-none absolute inset-0 overflow-hidden', className)}
    >
      <DotMatrixPattern
        spacing={22}
        radius={0.9}
        color="rgba(87, 104, 95, 0.22)"
        className="[mask-image:radial-gradient(ellipse_55%_95%_at_92%_20%,black_5%,transparent_80%)]"
      />
      <svg
        viewBox="0 0 640 200"
        preserveAspectRatio="xMaxYMid slice"
        className="absolute right-0 top-0 h-full w-[min(640px,75%)] opacity-80"
      >
        <path
          d="M120 190 C 210 135, 310 170, 410 105 S 565 65, 650 18"
          fill="none"
          stroke="rgba(138, 155, 145, 0.34)"
          strokeWidth="1"
        />
        <path
          d="M170 205 C 255 152, 345 184, 445 122 S 585 88, 660 44"
          fill="none"
          stroke="rgba(138, 155, 145, 0.26)"
          strokeWidth="1"
        />
        <path
          d="M235 215 C 315 170, 395 198, 495 142 S 610 112, 670 74"
          fill="none"
          stroke="rgba(229, 138, 60, 0.24)"
          strokeWidth="1.1"
        />
      </svg>
    </div>
  );
}

/**
 * Corner cartography motif for selective dark green panels (#12201B).
 * Pairs subtle sage elevation lines with a delicate amber ridge highlight.
 */
export function DarkPanelContours({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn('pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]', className)}
    >
      <ArchitecturalGridPattern
        size={48}
        color="rgba(138, 155, 145, 0.07)"
        className="[mask-image:radial-gradient(ellipse_75%_75%_at_100%_0%,black_10%,transparent_78%)]"
      />
      <svg
        viewBox="0 0 420 260"
        preserveAspectRatio="xMaxYMin slice"
        className="absolute right-0 top-0 h-full w-full opacity-90"
      >
        <path
          d="M150 -10 C 185 55, 250 70, 305 125 S 395 175, 445 215"
          fill="none"
          stroke="rgba(138, 155, 145, 0.16)"
          strokeWidth="1"
        />
        <path
          d="M195 -15 C 228 42, 285 55, 335 104 S 405 142, 450 175"
          fill="none"
          stroke="rgba(138, 155, 145, 0.13)"
          strokeWidth="1"
        />
        <path
          d="M245 -18 C 275 30, 322 40, 368 82 S 418 110, 455 136"
          fill="none"
          stroke="rgba(229, 138, 60, 0.34)"
          strokeWidth="1.2"
        />
        <circle cx="305" cy="125" r="2" fill="#E58A3C" opacity="0.5" />
        <circle cx="248" cy="60" r="1.8" fill="#8A9B91" opacity="0.45" />
      </svg>
    </div>
  );
}

/** Brand mark matching public/favicon.svg (architectural elevation contours). */
export function CampusMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 32 32"
      className={cn('h-7 w-7 shrink-0', className)}
      fill="none"
      aria-hidden="true"
    >
      <rect
        x="0.5"
        y="0.5"
        width="31"
        height="31"
        rx="8"
        fill="#182923"
        stroke="#E58A3C"
        strokeOpacity="0.45"
        strokeWidth="1"
      />
      <path
        d="M6.2 22.1 C9.0 20.2 11.7 20.5 14.8 18.9 C18.1 17.2 21.1 14.8 25.8 16.1"
        stroke="#8A9B91"
        strokeWidth="2.35"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M6.2 16.2 C10.0 16.0 12.2 11.5 16.4 10.5 C20.0 9.6 22.2 12.1 25.8 11.3"
        stroke="#E58A3C"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="16.5" cy="5.8" r="2.2" fill="#E58A3C" />
    </svg>
  );
}
