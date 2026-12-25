/**
 * Signature Moment #3: Relay ripple for group acknowledgement.
 * When a leader acknowledges (or a member's 10s ETag poll receives the acknowledgement),
 * a pulse ring leaves the leader avatar, staggered checkmarks (70ms step) land across
 * every active member, and the completion bar sweeps to 100% via transform: scaleX.
 * Announces the change via aria-live="polite" so screen readers convey the relay immediately.
 */
import * as React from 'react';
import { Check, Crown } from 'lucide-react';
import { Avatar } from '@/components/ui/avatar';
import { prefersReducedMotion } from '@/lib/viewTransition';
import { cn } from '@/lib/utils';
import type { GroupMember } from '@/types';

export function GroupAckRelay({
  members,
  leaderId,
  acknowledged,
  acknowledgedByName,
  relayTrigger,
  className,
}: {
  members: GroupMember[];
  leaderId: string;
  acknowledged: boolean;
  acknowledgedByName?: string | null;
  /** Increment when transitioning submitted -> acknowledged to play the relay wave. */
  relayTrigger: number;
  className?: string;
}) {
  const activeMembers = React.useMemo(
    () => members.filter((m) => m.status === 'active'),
    [members]
  );

  // Order leader first so the relay physically radiates from the leader along the row.
  const ordered = React.useMemo(
    () =>
      [...activeMembers].sort((a, b) => {
        if (a.id === leaderId) return -1;
        if (b.id === leaderId) return 1;
        return a.fullName.localeCompare(b.fullName);
      }),
    [activeMembers, leaderId]
  );

  const [litCount, setLitCount] = React.useState(acknowledged ? ordered.length : 0);
  const [pulseKey, setPulseKey] = React.useState(0);
  const [barFilled, setBarFilled] = React.useState(acknowledged);
  const [announcement, setAnnouncement] = React.useState('');

  React.useEffect(() => {
    if (!acknowledged) {
      setLitCount(0);
      setBarFilled(false);
      return;
    }

    if (relayTrigger <= 0 || prefersReducedMotion()) {
      setLitCount(ordered.length);
      setBarFilled(true);
      if (relayTrigger > 0 && acknowledgedByName) {
        setAnnouncement(`${acknowledgedByName} acknowledged for the group.`);
      }
      return;
    }

    setLitCount(0);
    setBarFilled(false);
    setPulseKey((k) => k + 1);
    if (acknowledgedByName) {
      setAnnouncement(`${acknowledgedByName} acknowledged for the group.`);
    }

    const timers: number[] = [];
    ordered.forEach((_, idx) => {
      timers.push(window.setTimeout(() => setLitCount(idx + 1), idx * 70 + 40));
    });
    timers.push(window.setTimeout(() => setBarFilled(true), ordered.length * 70 + 80));

    return () => {
      timers.forEach((t) => window.clearTimeout(t));
    };
  }, [acknowledged, relayTrigger, ordered.length, acknowledgedByName]);

  return (
    <div className={cn('space-y-4', className)}>
      <div className="flex flex-wrap items-center gap-4">
        {ordered.map((member, idx) => {
          const isLeader = member.id === leaderId;
          const isLit = acknowledged && idx < litCount;
          return (
            <div key={member.id} className="flex items-center gap-2.5">
              <div className="relative">
                <Avatar name={member.fullName} seed={member.email} color={member.avatarColor} size="md" />
                {isLeader && pulseKey > 0 ? (
                  <span
                    key={pulseKey}
                    aria-hidden="true"
                    className="relay-ring-pulse pointer-events-none absolute -inset-1 rounded-full border-2 border-[var(--amber)]"
                  />
                ) : null}
                <span
                  aria-hidden="true"
                  className={cn(
                    'absolute -bottom-1 -right-1 inline-flex h-[18px] w-[18px] items-center justify-center rounded-full border-2 border-[var(--surface)] transition-[opacity,transform] duration-220 ease-[var(--ease-out)]',
                    isLit
                      ? 'scale-100 bg-[var(--success)] text-white opacity-100'
                      : 'scale-75 bg-[var(--surface-subtle)] text-[var(--ink-subtle)] opacity-0'
                  )}
                >
                  <Check className="h-2.5 w-2.5 stroke-[3]" />
                </span>
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-[13px] font-medium text-[var(--ink)]">
                  <span className="truncate">{member.fullName}</span>
                  {isLeader ? (
                    <Crown
                      className="h-3.5 w-3.5 shrink-0 text-[var(--amber-text)]"
                      aria-label="Group leader"
                    />
                  ) : null}
                </div>
                <div className="text-[11.5px] text-[var(--ink-muted)]">
                  {isLeader ? 'Leader' : 'Member'}
                  {acknowledged ? ' · Acknowledged' : ''}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Group completion bar sweeping left-to-right on relay completion. */}
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-subtle)]">
        <div
          className="h-full w-full origin-left rounded-full bg-[var(--success)] transition-transform duration-320 ease-[var(--ease-out)]"
          style={{ transform: `scaleX(${barFilled ? 1 : 0})` }}
        />
      </div>

      <p aria-live="polite" className="sr-only">
        {announcement}
      </p>
    </div>
  );
}
