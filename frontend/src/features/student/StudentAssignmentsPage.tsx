/**
 * Student assignments workspace.
 * Combines a dark spruce summary strip, restrained header contours, URL-synced filters,
 * OneDrive submission links, two-step confirmation dialog, and visual group progress bars.
 */
import * as React from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import NumberFlow from '@number-flow/react';
import {
  ArrowUpRight,
  BookOpenCheck,
  CalendarClock,
  CheckCircle2,
  Clock,
  ExternalLink,
  Search,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { apiRequest, ApiError } from '@/lib/api';
import { DarkPanelContours, WorkspaceHeaderContours } from '@/components/backgrounds/CartographyLayers';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ProgressBar } from '@/components/ui/progress';
import { CardSkeleton, EmptyState, ErrorState } from '@/components/ui/states';
import { getDueMeta, formatDate, formatDateTime, pluralize } from '@/lib/format';
import { useAuthStore } from '@/store/authStore';
import { TwoStepConfirmDialog } from './TwoStepConfirmDialog';
import type { Assignment, SubmissionState } from '@/types';

type FilterStatus = 'all' | 'pending' | 'step_one_verified' | 'confirmed';

const FILTERS: Array<{ value: FilterStatus; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'pending', label: 'Pending' },
  { value: 'step_one_verified', label: 'Step 1 done' },
  { value: 'confirmed', label: 'Confirmed' },
];

export function StudentAssignmentsPage() {
  const user = useAuthStore((s) => s.user);
  const [searchParams, setSearchParams] = useSearchParams();
  const [assignments, setAssignments] = React.useState<Assignment[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState('');
  const [selected, setSelected] = React.useState<Assignment | null>(null);
  const [expandedIds, setExpandedIds] = React.useState<Set<string>>(() => new Set());

  const activeStatus = (searchParams.get('status') as FilterStatus) || 'all';
  const query = searchParams.get('q') || '';

  const loadAssignments = React.useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiRequest<{ assignments: Assignment[] }>('/assignments');
      setAssignments(res.assignments);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load assignments.');
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    loadAssignments();
  }, [loadAssignments]);

  function updateParam(key: string, value: string) {
    const next = new URLSearchParams(searchParams);
    if (!value || value === 'all') next.delete(key);
    else next.set(key, value);
    setSearchParams(next, { replace: true });
  }

  function handleSubmissionUpdated(assignmentId: string, submission: SubmissionState) {
    setAssignments((prev) =>
      prev.map((a) => {
        if (a.id !== assignmentId) return a;
        const wasConfirmed = a.mySubmission?.status === 'confirmed';
        const nowConfirmed = submission.status === 'confirmed';
        const gp = a.groupProgress ?? { totalMembers: 0, confirmedMembers: 0, stepOneMembers: 0 };
        return {
          ...a,
          mySubmission: submission,
          groupProgress: {
            ...gp,
            confirmedMembers:
              !wasConfirmed && nowConfirmed ? Math.min(gp.totalMembers, gp.confirmedMembers + 1) : gp.confirmedMembers,
          },
        };
      })
    );
  }

  function toggleExpand(id: string) {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  const confirmedCount = assignments.filter((a) => a.mySubmission?.status === 'confirmed').length;
  const stepOneCount = assignments.filter((a) => a.mySubmission?.status === 'step_one_verified').length;
  const pendingCount = assignments.length - confirmedCount - stepOneCount;
  const completionPct =
    assignments.length > 0 ? Math.round((confirmedCount / assignments.length) * 100) : 0;

  const filtered = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    return assignments.filter((a) => {
      const status = a.mySubmission?.status ?? 'pending';
      if (activeStatus !== 'all' && status !== activeStatus) return false;
      if (q && !a.title.toLowerCase().includes(q) && !a.description.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [assignments, activeStatus, query]);

  return (
    <div className="space-y-6">
      {/* Page header with restrained topographic edge accent */}
      <header className="relative overflow-hidden border-b border-[var(--border)] bg-[var(--canvas)] px-5 pb-6 pt-7 sm:px-8">
        <WorkspaceHeaderContours />
        <div className="relative z-10 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0">
            <h1 className="font-display text-[30px] font-semibold leading-[1.15] tracking-[-0.025em] text-[var(--ink)] sm:text-[34px]">
              Assignments
            </h1>
            <p className="mt-1.5 max-w-xl text-[14.5px] text-[var(--ink-muted)]">
              Welcome, {user?.fullName.split(' ')[0]}. Upload deliverables to OneDrive, then confirm each submission in two steps.
            </p>
          </div>
          <Link
            to="/groups"
            className="press-scale inline-flex h-9 shrink-0 items-center gap-1.5 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-3.5 text-[13.5px] font-medium text-[var(--ink)] hover:border-[var(--border-strong)]"
          >
            <Users className="h-4 w-4 text-[var(--amber-text)]" aria-hidden="true" />
            Manage groups
            <ArrowUpRight className="h-3.5 w-3.5 text-[var(--ink-muted)]" aria-hidden="true" />
          </Link>
        </div>
      </header>

      <div className="space-y-6 px-5 sm:px-8">
        {/* Selective Dark Spruce feature panel summarizing personal progress */}
        <section
          aria-label="Submission progress overview"
          className="relative overflow-hidden rounded-[var(--radius-xl)] border border-[var(--spruce-border)] bg-[var(--spruce-900)] p-5 text-[var(--ink-on-dark)] shadow-[var(--shadow-dark-panel)] sm:p-6"
        >
          <DarkPanelContours />
          <div className="relative z-10 grid gap-6 md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] md:items-center">
            <div>
              <div className="flex items-baseline gap-3">
                <span className="font-display text-[36px] font-semibold leading-none tracking-[-0.03em] text-[var(--ink-on-dark)] tabular-nums">
                  <NumberFlow value={completionPct} suffix="%" />
                </span>
                <span className="text-[14px] text-[var(--ink-on-dark-muted)]">
                  of assigned work confirmed
                </span>
              </div>
              <ProgressBar
                value={completionPct}
                tone="amber"
                dark
                label="Overall confirmed assignments"
                className="mt-4 max-w-md"
              />
            </div>

            <div className="grid grid-cols-3 gap-3 border-t border-[var(--spruce-border)] pt-4 md:border-l md:border-t-0 md:pl-6 md:pt-0">
              <div>
                <div className="font-display text-[22px] font-semibold text-[var(--success-dark)] tabular-nums">
                  <NumberFlow value={confirmedCount} />
                </div>
                <div className="text-[12.5px] text-[var(--ink-on-dark-subtle)]">Confirmed</div>
              </div>
              <div>
                <div className="font-display text-[22px] font-semibold text-[var(--amber)] tabular-nums">
                  <NumberFlow value={stepOneCount} />
                </div>
                <div className="text-[12.5px] text-[var(--ink-on-dark-subtle)]">Step 1 done</div>
              </div>
              <div>
                <div className="font-display text-[22px] font-semibold text-[var(--ink-on-dark)] tabular-nums">
                  <NumberFlow value={pendingCount} />
                </div>
                <div className="text-[12.5px] text-[var(--ink-on-dark-subtle)]">Pending</div>
              </div>
            </div>
          </div>
        </section>

        {/* Filter bar */}
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div
            role="tablist"
            aria-label="Filter assignments by status"
            className="flex flex-nowrap items-center gap-1 overflow-x-auto rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] p-1 scroll-subtle"
          >
            {FILTERS.map((f) => {
              const active = activeStatus === f.value;
              return (
                <button
                  key={f.value}
                  role="tab"
                  type="button"
                  aria-selected={active}
                  onClick={() => updateParam('status', f.value)}
                  className={`press-scale shrink-0 whitespace-nowrap rounded-[var(--radius-sm)] px-3 py-1.5 text-[13px] font-medium transition-colors cursor-pointer ${
                    active
                      ? 'bg-[var(--spruce-900)] text-[var(--ink-on-dark)]'
                      : 'text-[var(--ink-muted)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]'
                  }`}
                >
                  {f.label}
                </button>
              );
            })}
          </div>

          <div className="relative w-full md:w-72">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--ink-subtle)]"
              aria-hidden="true"
            />
            <Input
              aria-label="Search assignments"
              placeholder="Search assignments..."
              value={query}
              onChange={(e) => updateParam('q', e.target.value)}
              className="h-9 pl-9"
            />
          </div>
        </div>

        {/* Assignment list handling all four states */}
        {loading ? (
          <CardSkeleton rows={3} />
        ) : error ? (
          <ErrorState message={error} onRetry={loadAssignments} />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={<BookOpenCheck className="h-5 w-5" aria-hidden="true" />}
            title={assignments.length === 0 ? 'No assignments yet' : 'No matching assignments'}
            description={
              assignments.length === 0
                ? 'Assignments published by your professor will appear here along with OneDrive submission links.'
                : 'Adjust the status filter or search query to see other assignments.'
            }
            action={
              assignments.length > 0 ? (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setSearchParams({}, { replace: true })}
                >
                  Clear filters
                </Button>
              ) : null
            }
          />
        ) : (
          <div className="space-y-3.5">
            {filtered.map((assignment) => {
              const due = getDueMeta(assignment.dueDate);
              const status = assignment.mySubmission?.status ?? 'pending';
              const gp = assignment.groupProgress;
              const groupPct =
                gp && gp.totalMembers > 0
                  ? Math.round((gp.confirmedMembers / gp.totalMembers) * 100)
                  : 0;
              const expanded = expandedIds.has(assignment.id);
              const longDesc = assignment.description.length > 180;

              return (
                <article
                  key={assignment.id}
                  className="rounded-[var(--radius-xl)] border border-[var(--border)] bg-[var(--surface)] p-5 transition-[border-color] duration-150 hover:border-[var(--border-strong)] sm:p-6"
                >
                  <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        {status === 'confirmed' ? (
                          <Badge tone="confirmed">
                            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                            Confirmed
                          </Badge>
                        ) : status === 'step_one_verified' ? (
                          <Badge tone="step1">
                            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                            Awaiting Step 2
                          </Badge>
                        ) : (
                          <Badge tone="pending">Not submitted</Badge>
                        )}

                        <Badge tone={due.isOverdue && status !== 'confirmed' ? 'danger' : due.isSoon && status !== 'confirmed' ? 'step1' : 'neutral'}>
                          <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
                          {status === 'confirmed' ? `Due ${formatDate(assignment.dueDate)}` : due.label}
                        </Badge>

                        <Badge tone="teal">
                          {assignment.targetScope === 'all'
                            ? 'All students'
                            : assignment.targetGroups.map((g) => g.name).join(', ')}
                        </Badge>
                      </div>

                      <h2 className="mt-3 font-display text-[20px] font-semibold leading-snug tracking-[-0.015em] text-[var(--ink)]">
                        {assignment.title}
                      </h2>

                      <p className="mt-1.5 max-w-[72ch] text-[14.5px] leading-relaxed text-[var(--ink-muted)]">
                        {longDesc && !expanded
                          ? `${assignment.description.slice(0, 180).trimEnd()}...`
                          : assignment.description}
                      </p>
                      {longDesc ? (
                        <button
                          type="button"
                          onClick={() => toggleExpand(assignment.id)}
                          className="mt-1 text-[13px] font-medium text-[var(--amber-text)] hover:underline cursor-pointer"
                        >
                          {expanded ? 'Show less' : 'Read full brief'}
                        </button>
                      ) : null}

                      {status === 'confirmed' && assignment.mySubmission?.confirmedAt ? (
                        <p className="mt-3 text-[12.5px] text-[var(--success)] tabular-nums">
                          Confirmed on {formatDateTime(assignment.mySubmission.confirmedAt)}
                          {assignment.mySubmission.note ? ` · ${assignment.mySubmission.note}` : ''}
                        </p>
                      ) : null}
                    </div>

                    {/* Right actions */}
                    <div className="flex shrink-0 flex-wrap items-center gap-2 lg:flex-col lg:items-stretch lg:min-w-[196px]">
                      <a
                        href={assignment.onedriveUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="press-scale inline-flex h-9 items-center justify-center gap-1.5 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--canvas)] px-3.5 text-[13.5px] font-medium text-[var(--ink)] hover:border-[var(--border-strong)]"
                      >
                        OneDrive link
                        <ExternalLink className="h-3.5 w-3.5 text-[var(--ink-muted)]" aria-hidden="true" />
                      </a>

                      {status === 'confirmed' ? (
                        <Button variant="secondary" size="md" onClick={() => setSelected(assignment)}>
                          View confirmation
                        </Button>
                      ) : status === 'step_one_verified' ? (
                        <Button variant="amber" size="md" onClick={() => setSelected(assignment)}>
                          <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                          Complete Step 2
                        </Button>
                      ) : (
                        <Button variant="primary" size="md" onClick={() => setSelected(assignment)}>
                          <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                          Submit check
                        </Button>
                      )}
                    </div>
                  </div>

                  {/* Group progress bar */}
                  {gp && gp.totalMembers > 0 ? (
                    <div className="mt-5 border-t border-[var(--border)] pt-4">
                      <div className="flex items-center justify-between gap-4 text-[12.5px]">
                        <span className="font-medium text-[var(--ink-muted)]">
                          Group completion ({gp.confirmedMembers} of {pluralize(gp.totalMembers, 'member')} confirmed)
                        </span>
                        <span className="font-semibold text-[var(--ink)] tabular-nums">{groupPct}%</span>
                      </div>
                      <ProgressBar
                        value={groupPct}
                        tone={groupPct === 100 ? 'emerald' : 'amber'}
                        label={`Group completion for ${assignment.title}`}
                        className="mt-2"
                      />
                    </div>
                  ) : null}
                </article>
              );
            })}
          </div>
        )}
      </div>

      <TwoStepConfirmDialog
        assignment={selected}
        open={Boolean(selected)}
        onOpenChange={(open) => {
          if (!open) setSelected(null);
        }}
        onUpdated={handleSubmissionUpdated}
      />
    </div>
  );
}
