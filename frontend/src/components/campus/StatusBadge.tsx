/**
 * Unified status and submission-type badges using icon + text (never color alone).
 */
import { AlertTriangle, CheckCircle2, CircleDashed, Clock, User, Users } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import type { ComputedSubmissionStatus, SubmissionType } from '@/types';

export function SubmissionStatusBadge({
  status,
  isOverdue = false,
  isLate = false,
}: {
  status: ComputedSubmissionStatus;
  isOverdue?: boolean;
  isLate?: boolean;
}) {
  if (status === 'acknowledged') {
    return (
      <span className="inline-flex flex-wrap items-center gap-1.5">
        <Badge tone="confirmed">
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          Acknowledged
        </Badge>
        {isLate ? (
          <Badge tone="step1">
            <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
            Late
          </Badge>
        ) : null}
      </span>
    );
  }

  if (status === 'submitted') {
    return (
      <span className="inline-flex flex-wrap items-center gap-1.5">
        <Badge tone="step1">
          <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          Submitted
        </Badge>
        {isOverdue ? (
          <Badge tone="danger">
            <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
            Overdue
          </Badge>
        ) : isLate ? (
          <Badge tone="step1">Late</Badge>
        ) : null}
      </span>
    );
  }

  if (isOverdue) {
    return (
      <Badge tone="danger">
        <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        Overdue
      </Badge>
    );
  }

  return (
    <Badge tone="pending">
      <CircleDashed className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      Pending
    </Badge>
  );
}

export function SubmissionTypeBadge({ type }: { type: SubmissionType }) {
  return type === 'group' ? (
    <Badge tone="teal">
      <Users className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      Group
    </Badge>
  ) : (
    <Badge tone="neutral">
      <User className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      Individual
    </Badge>
  );
}
