/**
 * Signature Moment #5: Deadline horizon timeline.
 * Plots elapsed progress from assignment creation to deadline using transform-only fills.
 * Only under 24h remaining adds a slow 2.4s opacity breath. Refreshes label once per minute.
 */
import * as React from 'react';
import { AlertTriangle, CalendarClock, CheckCircle2 } from 'lucide-react';
import { formatDateTime } from '@/lib/format';
import { cn } from '@/lib/utils';

function computeHorizon(createdAt: string, dueDate: string, nowMs: number) {
  const start = new Date(createdAt).getTime();
  const due = new Date(dueDate).getTime();
  const span = Math.max(due - start, 3_600_000);
  const progress = Math.max(0, Math.min(1, (nowMs - start) / span));
  const remainingMs = due - nowMs;
  const isOverdue = remainingMs < 0;
  const isUrgent = !isOverdue && remainingMs <= 86_400_000;

  let label = '';
  if (isOverdue) {
    const hours = Math.max(1, Math.round(Math.abs(remainingMs) / 3_600_000));
    label = hours < 48 ? `${hours}h overdue` : `${Math.floor(hours / 24)}d overdue`;
  } else if (isUrgent) {
    const mins = Math.max(1, Math.round(remainingMs / 60_000));
    if (mins < 60) label = `Due in ${mins}m`;
    else {
      const h = Math.floor(mins / 60);
      const m = mins % 60;
      label = m > 0 ? `Due in ${h}h ${m}m` : `Due in ${h}h`;
    }
  } else {
    const days = Math.ceil(remainingMs / 86_400_000);
    label = `Due in ${days}d`;
  }

  return { progress, isOverdue, isUrgent, label };
}

export function DeadlineHorizon({
  createdAt,
  dueDate,
  acknowledged = false,
  className,
}: {
  createdAt: string;
  dueDate: string;
  acknowledged?: boolean;
  className?: string;
}) {
  const [nowMs, setNowMs] = React.useState(() => Date.now());

  // Update relative label once per minute only (no per-second timer churn).
  React.useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  const meta = computeHorizon(createdAt, dueDate, nowMs);
  const showUrgentBreath = !acknowledged && meta.isUrgent;

  const trackTone = acknowledged
    ? 'bg-[var(--success)]'
    : meta.isOverdue
      ? 'bg-[var(--danger)]'
      : meta.isUrgent
        ? 'bg-[var(--amber)]'
        : 'bg-[var(--teal)]';

  return (
    <div className={cn('space-y-1.5', className)}>
      <div className="flex flex-wrap items-center justify-between gap-2 text-[12.5px]">
        <span
          className={cn(
            'inline-flex items-center gap-1.5 font-medium',
            acknowledged
              ? 'text-[var(--success)]'
              : meta.isOverdue
                ? 'text-[var(--danger)]'
                : meta.isUrgent
                  ? 'text-[var(--amber-text)]'
                  : 'text-[var(--ink-muted)]'
          )}
        >
          {acknowledged ? (
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          ) : meta.isOverdue ? (
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          ) : (
            <CalendarClock
              className={cn('h-3.5 w-3.5 shrink-0', showUrgentBreath && 'horizon-breath')}
              aria-hidden="true"
            />
          )}
          <span>{acknowledged ? 'Completed' : meta.label}</span>
        </span>
        <span className="font-code text-[11.5px] text-[var(--ink-muted)] tabular-nums">
          Due {formatDateTime(dueDate)}
        </span>
      </div>

      <div
        className="relative h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-subtle)]"
        role="img"
        aria-label={`Timeline position: ${acknowledged ? 'completed' : meta.label}`}
      >
        <div
          className={cn(
            'h-full w-full origin-left rounded-full transition-transform duration-300 ease-[var(--ease-out)]',
            trackTone,
            showUrgentBreath && 'horizon-breath'
          )}
          style={{ transform: `scaleX(${acknowledged ? 1 : meta.progress})` }}
        />
      </div>
    </div>
  );
}
