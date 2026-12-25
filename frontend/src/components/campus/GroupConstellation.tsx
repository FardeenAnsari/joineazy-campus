/**
 * Lightweight SVG network motif illustrating a course group as connected nodes
 * radiating from the leader. Pure vector, zero dependencies, WCAG-hidden decorative map.
 */
import { cn } from '@/lib/utils';

export function GroupConstellation({
  memberCount,
  acknowledged = false,
  className,
}: {
  memberCount: number;
  acknowledged?: boolean;
  className?: string;
}) {
  const count = Math.max(1, Math.min(6, memberCount));
  const cx = 64;
  const cy = 40;
  const satellites = Array.from({ length: Math.max(0, count - 1) }, (_, idx) => {
    const angle = (idx / Math.max(1, count - 1)) * Math.PI * 1.4 - Math.PI * 0.7;
    return {
      x: Math.round(cx + Math.cos(angle) * 34),
      y: Math.round(cy + Math.sin(angle) * 24),
    };
  });

  const accent = acknowledged ? '#4EC99B' : '#E58A3C';

  return (
    <svg
      viewBox="0 0 128 80"
      aria-hidden="true"
      className={cn('h-16 w-24 shrink-0', className)}
    >
      <circle
        cx={cx}
        cy={cy}
        r="24"
        fill="none"
        stroke="rgba(138, 155, 145, 0.2)"
        strokeWidth="0.9"
        strokeDasharray="2 3"
      />
      {satellites.map((s, i) => (
        <g key={i}>
          <line
            x1={cx}
            y1={cy}
            x2={s.x}
            y2={s.y}
            stroke={acknowledged ? 'rgba(78, 201, 155, 0.65)' : 'rgba(138, 155, 145, 0.45)'}
            strokeWidth="1.2"
          />
          <circle
            cx={s.x}
            cy={s.y}
            r="4"
            fill={acknowledged ? accent : '#8A9B91'}
          />
        </g>
      ))}
      <circle cx={cx} cy={cy} r="6.5" fill={accent} />
      <circle cx={cx} cy={cy} r="10.5" fill="none" stroke={accent} strokeWidth="0.9" opacity="0.5" />
    </svg>
  );
}
