/**
 * Signature Moment #1: Terrain progress on course cards.
 * Generates deterministic contour elevation rings from the course ID hash.
 * Progress draws rings in via stroke-dashoffset; 100% reveals a summit marker.
 * Hover/focus gently drifts the single <g> wrapper (gated to pointer: fine in base.css).
 */
import * as React from 'react';
import { hashString } from '@/lib/viewTransition';
import { cn } from '@/lib/utils';

const RING_COUNT = 5;

function buildContourPaths(seed: number): { paths: string[]; cx: number; cy: number } {
  const cx = 135 + (seed % 50);
  const cy = 44 + ((seed >> 4) % 16);
  const skewX = ((seed >> 7) % 18) - 9;
  const skewY = ((seed >> 11) % 10) - 5;

  const paths = Array.from({ length: RING_COUNT }, (_, idx) => {
    const t = 1 - idx * 0.175;
    const rx = Math.round(138 * t);
    const ry = Math.round(48 * t);
    const ox = Math.round(cx + (skewX * idx) * 0.25);
    const oy = Math.round(cy + (skewY * idx) * 0.25);
    const x0 = ox - rx;
    const x1 = ox + rx;
    const topY = oy - ry;
    const botY = oy + ry;
    const wobble = ((seed + idx * 31) % 9) - 4;
    return `M ${x0} ${oy} C ${x0} ${topY - wobble}, ${ox - rx * 0.3} ${topY + wobble}, ${ox} ${topY} C ${ox + rx * 0.4} ${topY - wobble}, ${x1} ${topY + wobble}, ${x1} ${oy} C ${x1} ${botY - wobble}, ${ox + rx * 0.35} ${botY + wobble}, ${ox} ${botY} C ${ox - rx * 0.4} ${botY - wobble}, ${x0} ${botY + wobble}, ${x0} ${oy} Z`;
  });

  return { paths, cx: Math.round(cx + skewX * 0.9), cy: Math.round(cy + skewY * 0.9) };
}

export function TerrainTile({
  courseId,
  progressPct,
  className,
}: {
  courseId: string;
  progressPct: number;
  className?: string;
}) {
  const clamped = Math.max(0, Math.min(100, Number.isFinite(progressPct) ? progressPct : 0));
  const litRings = clamped === 0 ? 0 : Math.max(1, Math.round((clamped / 100) * RING_COUNT));
  const isSummit = clamped >= 100;

  const { paths, cx, cy } = React.useMemo(
    () => buildContourPaths(hashString(courseId)),
    [courseId]
  );

  // Subtle entrance reveal gated by IntersectionObserver so off-screen cards stay idle.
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
      { threshold: 0.1 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      aria-hidden="true"
      className={cn(
        'relative h-24 w-full overflow-hidden rounded-[var(--radius-md)] bg-[var(--spruce-950)]',
        className
      )}
    >
      <div
        className="absolute inset-0 opacity-60"
        style={{
          background:
            'radial-gradient(ellipse 68% 72% at 50% 52%, rgba(28, 56, 46, 0.72) 0%, transparent 72%)',
        }}
      />
      <svg viewBox="0 0 320 96" preserveAspectRatio="xMidYMid slice" className="relative h-full w-full">
        <g className={inView ? 'terrain-drift' : undefined}>
          {paths.map((d, i) => {
            const active = inView && i < litRings;
            const isTop = i === RING_COUNT - 1;
            const strokeColor = active
              ? isSummit && isTop
                ? '#4EC99B'
                : 'rgba(229, 138, 60, 0.78)'
              : 'rgba(138, 155, 145, 0.24)';

            return (
              <path
                key={i}
                d={d}
                pathLength={100}
                fill="none"
                stroke={strokeColor}
                strokeWidth={active ? (isTop && isSummit ? 1.8 : 1.35) : 0.9}
                strokeDasharray="100"
                strokeDashoffset={active ? 0 : i < litRings ? 100 : 0}
                className="terrain-ring"
                style={{ transitionDelay: `${i * 55}ms` }}
              />
            );
          })}

          {/* Summit beacon dot appears cleanly once progress hits 100%. */}
          <circle
            cx={cx}
            cy={cy}
            r={isSummit ? 4 : 2.2}
            fill={isSummit ? '#4EC99B' : 'rgba(229, 138, 60, 0.55)'}
            className="transition-[opacity,transform] duration-300 ease-[var(--ease-out)]"
            style={{
              opacity: isSummit ? 1 : clamped > 0 ? 0.75 : 0.3,
              transformOrigin: `${cx}px ${cy}px`,
              transform: isSummit ? 'scale(1)' : 'scale(0.85)',
            }}
          />
        </g>
      </svg>
    </div>
  );
}
