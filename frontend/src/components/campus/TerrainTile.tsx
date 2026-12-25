/**
 * Terrain Atlas course elevation sheet (Signature Moment #1).
 * Deterministic multi-strata contour SVG seeded from course.id with hairline coordinate
 * ticks, ridge elevation readout in Geist Mono, amber active strata, and summit marker at 100%.
 * Animates only transform, opacity, and stroke-dashoffset; pauses offscreen via IntersectionObserver.
 */
import * as React from 'react';
import { hashString } from '@/lib/viewTransition';
import { cn } from '@/lib/utils';

const RING_COUNT = 6;

function buildAtlasTerrain(seed: number): {
  paths: string[];
  cx: number;
  cy: number;
  lat: string;
  lon: string;
  ridge: string;
} {
  const cx = 148 + (seed % 76);
  const cy = 54 + ((seed >> 4) % 24);
  const skewX = ((seed >> 7) % 22) - 11;
  const skewY = ((seed >> 11) % 12) - 6;

  const paths = Array.from({ length: RING_COUNT }, (_, idx) => {
    const t = 1 - idx * 0.145;
    const rx = Math.round(168 * t);
    const ry = Math.round(62 * t);
    const ox = Math.round(cx + skewX * idx * 0.28);
    const oy = Math.round(cy + skewY * idx * 0.24);
    const x0 = ox - rx;
    const x1 = ox + rx;
    const topY = oy - ry;
    const botY = oy + ry;
    const w = ((seed + idx * 37) % 11) - 5;
    return `M${x0} ${oy}C${x0} ${topY - w},${ox - rx * 0.35} ${topY + w},${ox} ${topY}C${ox + rx * 0.4} ${topY - w},${x1} ${topY + w},${x1} ${oy}C${x1} ${botY - w},${ox + rx * 0.32} ${botY + w},${ox} ${botY}C${ox - rx * 0.42} ${botY - w},${x0} ${botY + w},${x0} ${oy}Z`;
  });

  const latNum = (18 + (seed % 340) / 10).toFixed(1);
  const lonNum = (72 + ((seed >> 6) % 180) / 10).toFixed(1);
  const ridge = `M${Math.max(12, cx - 130)} ${cy + 36} Q ${cx - 40} ${cy - 28}, ${cx + skewX} ${cy} T ${Math.min(350, cx + 140)} ${cy - 18}`;

  return {
    paths,
    cx: Math.round(cx + skewX * 1.15),
    cy: Math.round(cy + skewY * 0.95),
    lat: `${latNum}N`,
    lon: `${lonNum}E`,
    ridge,
  };
}

export function TerrainTile({
  courseId,
  progressPct,
  label,
  variant = 'card',
  className,
}: {
  courseId: string;
  progressPct: number;
  label?: string;
  variant?: 'card' | 'lead' | 'banner';
  className?: string;
}) {
  const clamped = Math.max(0, Math.min(100, Number.isFinite(progressPct) ? progressPct : 0));
  const litRings = clamped === 0 ? 0 : Math.max(1, Math.round((clamped / 100) * RING_COUNT));
  const isSummit = clamped >= 100;
  const elevationM = Math.round(clamped * 12);

  const terrain = React.useMemo(() => buildAtlasTerrain(hashString(courseId)), [courseId]);

  const ref = React.useRef<HTMLDivElement>(null);
  const [inView, setInView] = React.useState(false);

  React.useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setInView(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setInView(true);
          observer.disconnect();
        }
      },
      { threshold: 0.08 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const heightClass =
    variant === 'banner'
      ? 'h-36 sm:h-40'
      : variant === 'lead'
        ? 'h-36 sm:h-44'
        : 'h-28';

  return (
    <div
      ref={ref}
      aria-hidden="true"
      className={cn(
        'relative w-full overflow-hidden bg-[var(--spruce-950)]',
        heightClass,
        className
      )}
    >
      {/* Restrained mineral illumination + subtle grid */}
      <div
        className="absolute inset-0"
        style={{
          background: isSummit
            ? 'radial-gradient(ellipse 68% 82% at 62% 52%, rgba(31, 116, 88, 0.42) 0%, transparent 72%)'
            : 'radial-gradient(ellipse 72% 84% at 62% 52%, rgba(28, 56, 46, 0.72) 0%, transparent 72%)',
        }}
      />
      <div
        className="absolute inset-0 opacity-25"
        style={{
          backgroundImage:
            'linear-gradient(rgba(138,155,145,0.18) 1px, transparent 1px), linear-gradient(90deg, rgba(138,155,145,0.18) 1px, transparent 1px)',
          backgroundSize: '32px 32px',
          maskImage: 'radial-gradient(ellipse 80% 80% at 50% 50%, black 25%, transparent 90%)',
        }}
      />

      <svg
        viewBox="0 0 360 120"
        preserveAspectRatio="xMidYMid slice"
        className="relative h-full w-full"
      >
        <g className={inView ? 'terrain-drift' : undefined}>
          {/* Subtle ridge axis */}
          <path
            d={terrain.ridge}
            fill="none"
            stroke="rgba(138, 155, 145, 0.16)"
            strokeWidth="0.8"
            strokeDasharray="3 4"
          />

          {/* Elevation contour strata */}
          {terrain.paths.map((d, i) => {
            const active = inView && i < litRings;
            const isTop = i === RING_COUNT - 1;
            const strokeColor = active
              ? isSummit && isTop
                ? '#4EC99B'
                : i >= RING_COUNT - 2
                  ? 'rgba(229, 138, 60, 0.92)'
                  : 'rgba(229, 138, 60, 0.56)'
              : 'rgba(138, 155, 145, 0.24)';

            return (
              <path
                key={i}
                d={d}
                pathLength={100}
                fill="none"
                stroke={strokeColor}
                strokeWidth={active ? (isTop ? 1.65 : 1.25) : 0.85}
                strokeDasharray="100"
                strokeDashoffset={active ? 0 : i < litRings ? 100 : 0}
                className="terrain-ring"
                style={{ transitionDelay: `${i * 48}ms` }}
              />
            );
          })}

          {/* Summit crosshair + beacon */}
          <g
            className="transition-[opacity,transform] duration-300 ease-[var(--ease-out)]"
            style={{
              opacity: isSummit ? 1 : clamped > 0 ? 0.8 : 0.36,
              transformOrigin: `${terrain.cx}px ${terrain.cy}px`,
              transform: isSummit ? 'scale(1)' : 'scale(0.86)',
            }}
          >
            <line
              x1={terrain.cx - 8}
              y1={terrain.cy}
              x2={terrain.cx + 8}
              y2={terrain.cy}
              stroke={isSummit ? '#4EC99B' : 'rgba(229,138,60,0.65)'}
              strokeWidth="0.9"
            />
            <line
              x1={terrain.cx}
              y1={terrain.cy - 8}
              x2={terrain.cx}
              y2={terrain.cy + 8}
              stroke={isSummit ? '#4EC99B' : 'rgba(229,138,60,0.65)'}
              strokeWidth="0.9"
            />
            <circle
              cx={terrain.cx}
              cy={terrain.cy}
              r={isSummit ? 3.8 : 2.4}
              fill={isSummit ? '#4EC99B' : '#E58A3C'}
            />
          </g>
        </g>
      </svg>

      {/* Architectural coordinate metadata ticks */}
      <div className="pointer-events-none absolute inset-x-3.5 bottom-2.5 flex items-center justify-between font-code text-[10.5px] tracking-[0.04em] text-[var(--ink-on-dark-muted)]">
        <span className="inline-flex items-center gap-1.5 rounded bg-[rgba(12,17,16,0.72)] px-1.5 py-0.5">
          {label ? <span className="font-semibold text-[var(--amber)]">{label}</span> : null}
          <span className="opacity-75">
            {terrain.lat} {terrain.lon}
          </span>
        </span>
        <span
          className={cn(
            'rounded bg-[rgba(12,17,16,0.72)] px-1.5 py-0.5 font-medium',
            isSummit ? 'text-[var(--success-dark)]' : 'text-[var(--ink-on-dark)]'
          )}
        >
          {isSummit ? 'SUMMIT 1200M' : `ELV ${elevationM}M`}
        </span>
      </div>
    </div>
  );
}
