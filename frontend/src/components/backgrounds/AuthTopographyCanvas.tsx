/**
 * Isolated lazy-loaded interactive topographic background chunk for AuthPage.
 * Kept separate from CartographyLayers so student/professor routes never download WebGL/contour math.
 */
import { TopographyBackground } from '@/components/animate-ui/backgrounds/topography';
import { ArchitecturalGridPattern, DotMatrixPattern } from '@/components/backgrounds/CartographyLayers';
import { cn } from '@/lib/utils';

export function AuthTopographyCanvas({
  className,
  speed = 0.2,
}: {
  className?: string;
  speed?: number;
}) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        'pointer-events-none absolute inset-0 overflow-hidden bg-[var(--spruce-950)]',
        className
      )}
    >
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 75% 65% at 18% 22%, rgba(28, 56, 46, 0.52) 0%, transparent 62%), radial-gradient(ellipse 55% 48% at 86% 78%, rgba(229, 138, 60, 0.14) 0%, transparent 58%)',
        }}
      />
      <ArchitecturalGridPattern
        size={72}
        color="rgba(138, 155, 145, 0.08)"
        className="[mask-image:radial-gradient(ellipse_85%_80%_at_35%_45%,black_25%,transparent_100%)]"
      />
      <DotMatrixPattern
        spacing={26}
        radius={1}
        color="rgba(138, 155, 145, 0.18)"
        className="[mask-image:radial-gradient(ellipse_70%_70%_at_80%_20%,black_10%,transparent_75%)]"
      />
      <TopographyBackground
        interactive
        levels={11}
        speed={speed}
        scale={1.08}
        peak={0.82}
        transition={{ stiffness: 14, damping: 18, mass: 3.2 }}
        lineColor="rgba(138, 155, 145, 0.28)"
        className="pointer-events-none absolute inset-0 opacity-60"
      />
      <svg
        viewBox="0 0 960 900"
        preserveAspectRatio="xMidYMid slice"
        className="animate-topo-drift absolute inset-0 h-full w-full"
      >
        <path
          d="M-40 240 C 120 190, 220 320, 390 280 S 660 150, 820 210 S 960 310, 1020 270"
          fill="none"
          stroke="rgba(229, 138, 60, 0.28)"
          strokeWidth="1.25"
        />
        <path
          d="M-60 285 C 130 230, 235 365, 415 320 S 675 190, 855 250 S 980 350, 1040 310"
          fill="none"
          stroke="rgba(229, 138, 60, 0.48)"
          strokeWidth="1.5"
          className="animate-topo-pulse"
        />
        <path
          d="M-20 680 C 170 610, 290 740, 470 695 S 730 560, 990 640"
          fill="none"
          stroke="rgba(138, 155, 145, 0.2)"
          strokeWidth="1"
        />
        <path
          d="M-20 718 C 185 648, 305 776, 485 732 S 755 598, 1010 680"
          fill="none"
          stroke="rgba(78, 201, 155, 0.22)"
          strokeWidth="1.15"
        />
        <g stroke="rgba(138, 155, 145, 0.22)" strokeWidth="0.9">
          <line x1="168" y1="228" x2="318" y2="294" />
          <line x1="318" y1="294" x2="546" y2="220" />
          <line x1="546" y1="220" x2="734" y2="196" />
          <line x1="264" y1="676" x2="452" y2="700" />
          <line x1="452" y1="700" x2="686" y2="620" />
        </g>
        <g>
          <circle cx="168" cy="228" r="2.5" fill="#E58A3C" opacity="0.6" />
          <circle cx="318" cy="294" r="3" fill="#8A9B91" opacity="0.55" />
          <circle cx="546" cy="220" r="2.5" fill="#E58A3C" opacity="0.5" />
          <circle cx="734" cy="196" r="2" fill="#8A9B91" opacity="0.5" />
          <circle cx="264" cy="676" r="2" fill="#4EC99B" opacity="0.45" />
          <circle cx="452" cy="700" r="2.5" fill="#8A9B91" opacity="0.5" />
          <circle cx="686" cy="620" r="2" fill="#E58A3C" opacity="0.45" />
        </g>
      </svg>
    </div>
  );
}
export default AuthTopographyCanvas;
