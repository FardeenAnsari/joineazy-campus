/**
 * Popup card showing full assignment details and live student/group submission updates.
 * Fetches data from the existing GET /api/analytics/tracking?assignmentId=... endpoint.
 * Kept intentionally small and readable so every helper has one clear job.
 */
import * as React from 'react';
import {
  CalendarClock,
  CheckCircle2,
  Clock,
  ExternalLink,
  Pencil,
  User,
  Users,
} from 'lucide-react';
import { apiRequest, ApiError } from '@/lib/api';
import { DarkPanelContours } from '@/components/backgrounds/CartographyLayers';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { ProgressBar } from '@/components/ui/progress';
import { CardSkeleton, EmptyState, ErrorState } from '@/components/ui/states';
import { formatDateTime } from '@/lib/format';
import type { Assignment, TrackingRow } from '@/types';

type ViewMode = 'group' | 'student';
type StatusFilter = 'all' | 'confirmed' | 'step_one_verified' | 'pending';

interface GroupBucket {
  key: string;
  name: string;
  code: string | null;
  isIndividual: boolean;
  rows: TrackingRow[];
  confirmedCount: number;
  stepOneCount: number;
  pendingCount: number;
}

/** Group tracking rows by team, placing ungrouped students in one "Individual students" section. */
function groupRowsByTeam(rows: TrackingRow[]): GroupBucket[] {
  const map = new Map<string, GroupBucket>();

  for (const row of rows) {
    const isIndividual = !row.groupId;
    const key = isIndividual ? '__individual__' : row.groupId!;

    if (!map.has(key)) {
      map.set(key, {
        key,
        name: isIndividual ? 'Individual students' : row.groupName ?? 'Unnamed group',
        code: isIndividual ? null : row.groupCode,
        isIndividual,
        rows: [],
        confirmedCount: 0,
        stepOneCount: 0,
        pendingCount: 0,
      });
    }

    const bucket = map.get(key)!;
    bucket.rows.push(row);

    if (row.status === 'confirmed') bucket.confirmedCount += 1;
    else if (row.status === 'step_one_verified') bucket.stepOneCount += 1;
    else bucket.pendingCount += 1;
  }

  // Sort teams A-Z and keep individual students at the bottom.
  return Array.from(map.values()).sort((a, b) => {
    if (a.isIndividual !== b.isIndividual) return a.isIndividual ? 1 : -1;
    return a.name.localeCompare(b.name);
  });
}

/** Render a consistent badge for a student's submission state. */
function StatusBadge({ status }: { status: TrackingRow['status'] }) {
  if (status === 'confirmed') {
    return (
      <Badge tone="confirmed">
        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
        Confirmed
      </Badge>
    );
  }
  if (status === 'step_one_verified') {
    return (
      <Badge tone="step1">
        <Clock className="h-3.5 w-3.5" aria-hidden="true" />
        Step 1 done
      </Badge>
    );
  }
  return <Badge tone="pending">Pending</Badge>;
}

/** Return the most useful timestamp label for a student row. */
function getStatusTimestamp(row: TrackingRow): string {
  if (row.status === 'confirmed' && row.confirmedAt) {
    return `Confirmed ${formatDateTime(row.confirmedAt)}`;
  }
  if (row.status === 'step_one_verified' && row.stepOneAt) {
    return `Step 1 at ${formatDateTime(row.stepOneAt)}`;
  }
  return 'Not submitted yet';
}

export function AssignmentDetailsDialog({
  assignment,
  open,
  onOpenChange,
  onEdit,
}: {
  assignment: Assignment | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onEdit: (assignment: Assignment) => void;
}) {
  const [rows, setRows] = React.useState<TrackingRow[]>([]);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState('');
  const [viewMode, setViewMode] = React.useState<ViewMode>('group');
  const [statusFilter, setStatusFilter] = React.useState<StatusFilter>('all');

  const requestIdRef = React.useRef(0);

  // Load fresh student-wise submission records each time a card is opened.
  const loadSubmissions = React.useCallback(async (assignmentId: string) => {
    const requestId = ++requestIdRef.current;
    setLoading(true);
    setError('');
    try {
      const res = await apiRequest<{ rows: TrackingRow[] }>(
        `/analytics/tracking?assignmentId=${assignmentId}`
      );
      if (requestId === requestIdRef.current) setRows(res.rows);
    } catch (err) {
      if (requestId === requestIdRef.current) {
        setError(err instanceof ApiError ? err.message : 'Unable to load submission details.');
      }
    } finally {
      if (requestId === requestIdRef.current) setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    if (!open || !assignment) return;
    setViewMode('group');
    setStatusFilter('all');
    loadSubmissions(assignment.id);
  }, [open, assignment, loadSubmissions]);

  if (!assignment) return null;

  // Overall totals always reflect every expected student for this assignment.
  const totalExpected = rows.length;
  const confirmedTotal = rows.filter((r) => r.status === 'confirmed').length;
  const stepOneTotal = rows.filter((r) => r.status === 'step_one_verified').length;
  const pendingTotal = Math.max(0, totalExpected - confirmedTotal - stepOneTotal);
  const completionPct = totalExpected > 0 ? Math.round((confirmedTotal / totalExpected) * 100) : 0;

  // Apply the quick status filter before displaying either grouped or flat view.
  const filteredRows =
    statusFilter === 'all' ? rows : rows.filter((r) => r.status === statusFilter);
  const groupedBuckets = groupRowsByTeam(filteredRows);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <div className="mb-1 flex flex-wrap items-center gap-2">
            <Badge tone="neutral">
              <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
              Due {formatDateTime(assignment.dueDate)}
            </Badge>
            <Badge tone={assignment.targetScope === 'all' ? 'teal' : 'step1'}>
              {assignment.targetScope === 'all'
                ? 'All students'
                : `Groups: ${assignment.targetGroups.map((g) => g.name).join(', ')}`}
            </Badge>
          </div>
          <DialogTitle>{assignment.title}</DialogTitle>
          <DialogDescription>{assignment.description}</DialogDescription>
        </DialogHeader>

        {/* OneDrive folder link */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--canvas)] px-4 py-3">
          <div className="min-w-0 flex-1">
            <div className="text-[12px] font-medium text-[var(--ink-muted)]">
              OneDrive submission folder
            </div>
            <div className="mt-0.5 truncate font-code text-[12.5px] text-[var(--ink)]">
              {assignment.onedriveUrl}
            </div>
          </div>
          <a
            href={assignment.onedriveUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="press-scale inline-flex h-8 shrink-0 items-center gap-1.5 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-3 text-[13px] font-medium text-[var(--ink)] hover:border-[var(--border-strong)]"
          >
            Open link
            <ExternalLink className="h-3.5 w-3.5 text-[var(--amber-text)]" aria-hidden="true" />
          </a>
        </div>

        {/* Summary panel in the brand's dark spruce green accent */}
        <section className="relative mt-4 overflow-hidden rounded-[var(--radius-xl)] border border-[var(--spruce-border)] bg-[var(--spruce-900)] p-4 text-[var(--ink-on-dark)] sm:p-5">
          <DarkPanelContours />
          <div className="relative z-10 grid gap-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
            <div>
              <div className="flex items-baseline gap-2.5">
                <span className="font-display text-[28px] font-semibold leading-none tabular-nums">
                  {completionPct}%
                </span>
                <span className="text-[13px] text-[var(--ink-on-dark-muted)]">
                  confirmed ({confirmedTotal} of {totalExpected})
                </span>
              </div>
              <ProgressBar
                value={completionPct}
                tone={completionPct === 100 ? 'emerald' : 'amber'}
                dark
                label={`Submission progress for ${assignment.title}`}
                className="mt-3 max-w-sm"
              />
            </div>

            <div className="flex items-center gap-5 border-t border-[var(--spruce-border)] pt-3 text-[13px] sm:border-l sm:border-t-0 sm:pl-6 sm:pt-0">
              <div>
                <div className="font-display text-[20px] font-semibold leading-none text-[var(--success-dark)] tabular-nums">
                  {confirmedTotal}
                </div>
                <div className="mt-1 text-[12px] text-[var(--ink-on-dark-subtle)]">Confirmed</div>
              </div>
              <div>
                <div className="font-display text-[20px] font-semibold leading-none text-[var(--amber)] tabular-nums">
                  {stepOneTotal}
                </div>
                <div className="mt-1 text-[12px] text-[var(--ink-on-dark-subtle)]">Step 1</div>
              </div>
              <div>
                <div className="font-display text-[20px] font-semibold leading-none text-[var(--ink-on-dark)] tabular-nums">
                  {pendingTotal}
                </div>
                <div className="mt-1 text-[12px] text-[var(--ink-on-dark-subtle)]">Pending</div>
              </div>
            </div>
          </div>
        </section>

        {/* Controls: switch between Group-wise and Student-wise views + status filter */}
        <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div
            role="group"
            aria-label="View submission list by"
            className="inline-flex w-fit rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--canvas)] p-1"
          >
            <button
              type="button"
              onClick={() => setViewMode('group')}
              className={`inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] px-3 py-1.5 text-[13px] font-medium cursor-pointer ${
                viewMode === 'group'
                  ? 'bg-[var(--spruce-900)] text-[var(--ink-on-dark)]'
                  : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
              }`}
            >
              <Users className="h-3.5 w-3.5" aria-hidden="true" />
              By group
            </button>
            <button
              type="button"
              onClick={() => setViewMode('student')}
              className={`inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] px-3 py-1.5 text-[13px] font-medium cursor-pointer ${
                viewMode === 'student'
                  ? 'bg-[var(--spruce-900)] text-[var(--ink-on-dark)]'
                  : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
              }`}
            >
              <User className="h-3.5 w-3.5" aria-hidden="true" />
              Individual list
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                ['all', 'All'],
                ['confirmed', 'Confirmed'],
                ['step_one_verified', 'Step 1'],
                ['pending', 'Pending'],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                onClick={() => setStatusFilter(value)}
                className={`rounded-[var(--radius-sm)] border px-2.5 py-1 text-[12.5px] font-medium cursor-pointer ${
                  statusFilter === value
                    ? 'border-[var(--spruce-900)] bg-[var(--spruce-900)] text-[var(--ink-on-dark)]'
                    : 'border-[var(--border)] bg-[var(--surface)] text-[var(--ink-muted)] hover:border-[var(--border-strong)]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Submission breakdown body */}
        <div className="mt-4">
          {loading ? (
            <CardSkeleton rows={2} />
          ) : error ? (
            <ErrorState message={error} onRetry={() => loadSubmissions(assignment.id)} />
          ) : filteredRows.length === 0 ? (
            <EmptyState
              icon={<Users className="h-5 w-5" aria-hidden="true" />}
              title={rows.length === 0 ? 'No students assigned' : 'No matching students'}
              description={
                rows.length === 0
                  ? 'Students matching this assignment target scope will appear here.'
                  : 'Switch the status filter to view other submission updates.'
              }
            />
          ) : viewMode === 'group' ? (
            <div className="space-y-3.5">
              {groupedBuckets.map((bucket) => {
                const groupPct =
                  bucket.rows.length > 0
                    ? Math.round((bucket.confirmedCount / bucket.rows.length) * 100)
                    : 0;
                return (
                  <div
                    key={bucket.key}
                    className="overflow-hidden rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)]"
                  >
                    {/* Group header */}
                    <div className="border-b border-[var(--border)] bg-[var(--canvas)] px-4 py-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2">
                          <span className="truncate font-display text-[15px] font-semibold text-[var(--ink)]">
                            {bucket.name}
                          </span>
                          {bucket.code ? (
                            <span className="font-code text-[12px] text-[var(--ink-muted)]">
                              {bucket.code}
                            </span>
                          ) : (
                            <Badge tone="neutral">Individual</Badge>
                          )}
                        </div>
                        <span className="text-[12.5px] font-medium text-[var(--ink-muted)] tabular-nums">
                          {bucket.confirmedCount}/{bucket.rows.length} confirmed ({groupPct}%)
                        </span>
                      </div>
                      <ProgressBar
                        value={groupPct}
                        tone={groupPct === 100 ? 'emerald' : 'amber'}
                        label={`${bucket.name} submission progress`}
                        className="mt-2 h-1.5"
                      />
                    </div>

                    {/* Students inside this group */}
                    <ul className="divide-y divide-[var(--border)]">
                      {bucket.rows.map((row) => (
                        <li
                          key={row.studentId}
                          className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
                        >
                          <div className="flex min-w-0 items-start gap-2.5">
                            <Avatar name={row.studentName} color={row.avatarColor} size="sm" />
                            <div className="min-w-0">
                              <div className="font-medium text-[13.5px] text-[var(--ink)]">
                                {row.studentName}{' '}
                                <span className="font-code text-[12px] font-normal text-[var(--ink-muted)]">
                                  ({row.studentCode})
                                </span>
                              </div>
                              <div className="text-[12px] text-[var(--ink-muted)]">
                                {getStatusTimestamp(row)}
                              </div>
                              {row.note ? (
                                <p className="mt-1 text-[12.5px] text-[var(--ink-muted)]">
                                  Note: {row.note}
                                </p>
                              ) : null}
                            </div>
                          </div>
                          <div className="shrink-0 pl-9 sm:pl-0">
                            <StatusBadge status={row.status} />
                          </div>
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="overflow-hidden rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)]">
              <div className="overflow-x-auto scroll-subtle">
                <table className="w-full min-w-[540px] border-collapse text-left text-[13px]">
                  <thead>
                    <tr className="border-b border-[var(--border)] bg-[var(--canvas)] text-[12px] font-medium text-[var(--ink-muted)]">
                      <th className="px-4 py-2.5">Student</th>
                      <th className="px-4 py-2.5">Type / Group</th>
                      <th className="px-4 py-2.5">Status</th>
                      <th className="px-4 py-2.5">Updated</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border)]">
                    {filteredRows.map((row) => (
                      <tr key={row.studentId} className="align-top hover:bg-[var(--surface-hover)]">
                        <td className="px-4 py-3">
                          <div className="flex items-start gap-2.5">
                            <Avatar name={row.studentName} color={row.avatarColor} size="sm" />
                            <div className="min-w-0">
                              <div className="font-medium text-[var(--ink)]">{row.studentName}</div>
                              <div className="font-code text-[11.5px] text-[var(--ink-muted)]">
                                {row.studentCode}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          {row.groupName ? (
                            <div>
                              <div className="font-medium text-[var(--ink)]">{row.groupName}</div>
                              <div className="font-code text-[11.5px] text-[var(--ink-muted)]">
                                {row.groupCode}
                              </div>
                            </div>
                          ) : (
                            <Badge tone="neutral">Individual</Badge>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3">
                          <StatusBadge status={row.status} />
                        </td>
                        <td className="px-4 py-3 text-[12px] text-[var(--ink-muted)]">
                          <div>{getStatusTimestamp(row)}</div>
                          {row.note ? <div className="mt-0.5">{row.note}</div> : null}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {/* Footer actions */}
        <div className="mt-6 flex flex-col-reverse gap-2 border-t border-[var(--border)] pt-4 sm:flex-row sm:justify-between">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              onOpenChange(false);
              onEdit(assignment);
            }}
          >
            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
            Edit assignment
          </Button>
          <Button variant="primary" size="sm" onClick={() => onOpenChange(false)}>
            Close
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
