/**
 * Student Dashboard — Terrain Atlas Broadsheet (/student).
 * Editorial Fraunces greeting, asymmetric Deep Spruce elevation overview + Next Due focus card,
 * and deterministic topographic course atlas cards rendered instantaneously from SWR cache.
 */
import * as React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import NumberFlow from '@number-flow/react';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  Users,
} from 'lucide-react';
import { ApiError } from '@/lib/api';
import { fetchCached, getCached } from '@/lib/queryCache';
import { DarkPanelContours, WorkspaceHeaderContours } from '@/components/backgrounds/CartographyLayers';
import { TerrainTile } from '@/components/campus/TerrainTile';
import { SubmissionStatusBadge, SubmissionTypeBadge } from '@/components/campus/StatusBadge';
import { Badge } from '@/components/ui/badge';
import { ProgressBar } from '@/components/ui/progress';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/states';
import { formatDate, pluralize } from '@/lib/format';
import { navigateWithTransition } from '@/lib/viewTransition';
import { useAuthStore } from '@/store/authStore';
import type { StudentCourseCard } from '@/types';

function AtlasSkeleton() {
  return (
    <div className="space-y-6">
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <Skeleton className="h-44 w-full rounded-[var(--radius-xl)]" />
        <Skeleton className="h-44 w-full rounded-[var(--radius-xl)]" />
      </div>
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
        {Array.from({ length: 4 }).map((_, i) => (
          <div
            key={i}
            className="overflow-hidden rounded-[var(--radius-xl)] border border-[var(--border)] bg-[var(--surface)]"
          >
            <Skeleton className="h-32 w-full rounded-none" />
            <div className="space-y-2.5 p-5">
              <Skeleton className="h-4 w-20" />
              <Skeleton className="h-6 w-3/4" />
              <Skeleton className="h-2 w-full" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export function StudentDashboardPage({
  onInvitesChanged,
}: {
  onInvitesChanged?: (count: number) => void;
}) {
  const user = useAuthStore((s) => s.user);
  const navigate = useNavigate();

  const cached = getCached<{ courses: StudentCourseCard[] }>('/courses');
  const [courses, setCourses] = React.useState<StudentCourseCard[]>(cached?.courses ?? []);
  const [loading, setLoading] = React.useState(!cached);
  const [error, setError] = React.useState('');

  const load = React.useCallback(async (force = false) => {
    if (!getCached('/courses')) setLoading(true);
    setError('');
    try {
      const res = await fetchCached<{ courses: StudentCourseCard[] }>('/courses', { force });
      setCourses(res.courses);
      // Update sidebar invite count directly from course totals (avoids redundant /groups fetch).
      const totalInvites = res.courses.reduce((sum, c) => sum + c.pendingInviteCount, 0);
      onInvitesChanged?.(totalInvites);
    } catch (err) {
      if (!getCached('/courses')) {
        setError(err instanceof ApiError ? err.message : 'Unable to load your courses.');
      }
    } finally {
      setLoading(false);
    }
  }, [onInvitesChanged]);

  React.useEffect(() => {
    load();
  }, [load]);

  const totals = React.useMemo(
    () =>
      courses.reduce(
        (acc, c) => ({
          total: acc.total + c.totalAssignments,
          ack: acc.ack + c.acknowledgedCount,
          submitted: acc.submitted + c.submittedCount,
          overdue: acc.overdue + c.overdueCount,
        }),
        { total: 0, ack: 0, submitted: 0, overdue: 0 }
      ),
    [courses]
  );

  const overallPct = totals.total > 0 ? Math.round((totals.ack / totals.total) * 100) : 0;

  // Pick the earliest unacknowledged assignment across all enrolled courses for the focus card.
  const urgentItem = React.useMemo(() => {
    const candidates = courses
      .filter((c) => c.nextDueAssignment)
      .map((c) => ({ course: c, assignment: c.nextDueAssignment! }));
    candidates.sort(
      (a, b) => new Date(a.assignment.dueDate).getTime() - new Date(b.assignment.dueDate).getTime()
    );
    return candidates[0] ?? null;
  }, [courses]);

  const firstName = user?.fullName.split(' ')[0] ?? 'Student';

  // Split featured pair only when >= 2 courses so grid rows remain balanced at every breakpoint.
  const leadCourses = courses.length >= 2 ? courses.slice(0, 2) : [];
  const restCourses = courses.length >= 2 ? courses.slice(2) : courses;

  function renderCourseCard(course: StudentCourseCard, variant: 'lead' | 'card') {
    const isLead = variant === 'lead';
    return (
      <Link
        key={course.id}
        to={`/student/courses/${course.id}`}
        onClick={(e) => {
          if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
          e.preventDefault();
          navigateWithTransition(navigate, `/student/courses/${course.id}`);
        }}
        className="group flex flex-col overflow-hidden rounded-[var(--radius-xl)] border border-[var(--border)] bg-[var(--surface)] transition-[border-color,background-color] duration-150 hover:border-[var(--amber-border)] hover:bg-[var(--surface-tint)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--amber)]"
      >
        <TerrainTile
          courseId={course.id}
          progressPct={course.progressPct}
          label={course.code}
          variant={isLead ? 'lead' : 'card'}
        />

        <div className="flex flex-1 flex-col p-5">
          <div
            className="flex flex-wrap items-center justify-between gap-2"
            style={{ viewTransitionName: `course-code-${course.id}` } as React.CSSProperties}
          >
            <span className="font-code text-[11.5px] font-medium text-[var(--ink-subtle)]">
              {course.professorName}
            </span>
            {course.progressPct === 100 && course.totalAssignments > 0 ? (
              <Badge tone="confirmed">
                <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                Complete
              </Badge>
            ) : course.overdueCount > 0 ? (
              <Badge tone="danger">
                <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                {course.overdueCount} overdue
              </Badge>
            ) : course.pendingInviteCount > 0 ? (
              <Badge tone="amberDark" className="text-[var(--amber-text)]">
                {course.pendingInviteCount} invite
              </Badge>
            ) : null}
          </div>

          <h2
            className={
              isLead
                ? 'mt-2 font-display-sm text-[22px] font-medium leading-[1.2] text-[var(--ink)] sm:text-[25px]'
                : 'mt-2 font-display-sm text-[19px] font-medium leading-[1.25] text-[var(--ink)]'
            }
            style={{ viewTransitionName: `course-title-${course.id}` } as React.CSSProperties}
          >
            {course.title}
          </h2>

          {/* Compact next-due ledger strip */}
          <div className="mt-4 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--ivory)] p-3 text-[12.5px]">
            {course.nextDueAssignment ? (
              <>
                <div className="flex items-center justify-between gap-2 text-[var(--ink-muted)]">
                  <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap">
                    <CalendarClock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    Next due
                  </span>
                  <SubmissionTypeBadge type={course.nextDueAssignment.submissionType} />
                </div>
                <div className="mt-1.5 line-clamp-1 font-medium text-[var(--ink)]">
                  {course.nextDueAssignment.title}
                </div>
                <div className="mt-1.5 flex flex-wrap items-center justify-between gap-1.5">
                  <span className="font-code text-[11px] text-[var(--ink-muted)] tabular-nums">
                    {formatDate(course.nextDueAssignment.dueDate)}
                  </span>
                  <SubmissionStatusBadge
                    status={course.nextDueAssignment.myStatus}
                    isOverdue={course.nextDueAssignment.isOverdue}
                  />
                </div>
              </>
            ) : (
              <div className="flex items-center gap-2 text-[var(--success)]">
                <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>All assignments acknowledged</span>
              </div>
            )}
          </div>

          <div className="mt-auto pt-4">
            <div className="flex items-center justify-between text-[12px] tabular-nums">
              <span className="text-[var(--ink-muted)]">
                {course.acknowledgedCount}/{course.totalAssignments} acknowledged
              </span>
              <span className="font-code font-medium text-[var(--ink)]">{course.progressPct}%</span>
            </div>
            <ProgressBar
              value={course.progressPct}
              tone={course.progressPct === 100 ? 'emerald' : 'amber'}
              label={`${course.code} completion`}
              className="mt-1.5"
            />
            <div className="mt-3.5 flex items-center justify-between gap-2 border-t border-[var(--surface-subtle)] pt-3 text-[12.5px]">
              <span className="truncate text-[var(--ink-muted)]">
                {course.myGroup ? course.myGroup.name : 'No group yet'}
              </span>
              <span className="inline-flex shrink-0 items-center gap-1 font-medium text-[var(--amber-text)]">
                Open sheet
                <ArrowRight
                  className="h-3.5 w-3.5 transition-transform duration-150 group-hover:translate-x-0.5"
                  aria-hidden="true"
                />
              </span>
            </div>
          </div>
        </div>
      </Link>
    );
  }

  return (
    <div className="page-unfold">
      {/* Editorial broadsheet header */}
      <header className="atlas-grid-paper relative overflow-hidden border-b border-[var(--border)] bg-[var(--canvas)] px-5 pb-7 pt-8 sm:px-9 sm:pt-10">
        <WorkspaceHeaderContours />
        <div className="relative z-10 flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0">
            <div className="font-code text-[11.5px] tracking-[0.06em] text-[var(--ink-subtle)]">
              STUDENT ATLAS · {pluralize(courses.length, 'COURSE').toUpperCase()}
            </div>
            <h1 className="mt-2 font-display text-[clamp(2rem,4vw,3rem)] font-medium leading-[1.06] text-[var(--ink)]">
              {getGreeting()}, {firstName}.
            </h1>
            <p className="mt-2.5 max-w-xl text-[15px] leading-relaxed text-[var(--ink-muted)]">
              Every course maps as a terrain sheet. Open one to manage your group, check deadlines, and confirm uploads.
            </p>
          </div>
          <Link
            to="/student/groups"
            className="press-scale inline-flex min-h-[42px] shrink-0 items-center gap-2 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-4 text-[13.5px] font-medium text-[var(--ink)] hover:border-[var(--border-strong)]"
          >
            <Users className="h-4 w-4 text-[var(--amber-text)]" aria-hidden="true" />
            All course groups
          </Link>
        </div>
      </header>

      <div className="space-y-7 px-5 pt-7 sm:px-9">
        {loading ? (
          <AtlasSkeleton />
        ) : error ? (
          <ErrorState message={error} onRetry={() => load(true)} />
        ) : courses.length === 0 ? (
          <EmptyState
            icon={<BookOpen className="h-5 w-5" aria-hidden="true" />}
            title="No courses enrolled yet"
            description="Your professor will enroll your student account into courses for this term."
          />
        ) : (
          <>
            {/* Asymmetric elevation overview + urgent assignment focus */}
            <div className="grid gap-5 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
              <section
                aria-label="Overall semester elevation"
                className="relative overflow-hidden rounded-[var(--radius-xl)] border border-[var(--spruce-border)] bg-[var(--spruce-900)] p-6 text-[var(--ink-on-dark)] shadow-[var(--shadow-dark-panel)] sm:p-7"
              >
                <DarkPanelContours />
                <div className="relative z-10 flex h-full flex-col justify-between gap-6">
                  <div>
                    <div className="font-code text-[11px] tracking-[0.06em] text-[var(--amber)]">
                      SEMESTER ELEVATION
                    </div>
                    <div className="mt-2 flex flex-wrap items-baseline gap-3">
                      <span className="font-display text-[clamp(2.5rem,5vw,3.5rem)] font-medium leading-none text-[var(--ink-on-dark)] tabular-nums">
                        <NumberFlow value={overallPct} suffix="%" />
                      </span>
                      <span className="text-[14px] text-[var(--ink-on-dark-muted)]">
                        {totals.ack} of {totals.total} assignments acknowledged
                      </span>
                    </div>
                    <ProgressBar
                      value={overallPct}
                      tone={overallPct === 100 ? 'emerald' : 'amber'}
                      dark
                      label="Overall progress across enrolled courses"
                      className="mt-4 max-w-md"
                    />
                  </div>

                  <dl className="grid grid-cols-3 gap-4 border-t border-[var(--spruce-border)] pt-4">
                    <div>
                      <dd className="font-code text-[20px] font-medium text-[var(--success-dark)] tabular-nums">
                        <NumberFlow value={totals.ack} />
                      </dd>
                      <dt className="text-[12px] text-[var(--ink-on-dark-subtle)]">Acknowledged</dt>
                    </div>
                    <div>
                      <dd className="font-code text-[20px] font-medium text-[var(--amber)] tabular-nums">
                        <NumberFlow value={totals.submitted} />
                      </dd>
                      <dt className="text-[12px] text-[var(--ink-on-dark-subtle)]">Submitted</dt>
                    </div>
                    <div>
                      <dd className="font-code text-[20px] font-medium text-[var(--danger-dark)] tabular-nums">
                        <NumberFlow value={totals.overdue} />
                      </dd>
                      <dt className="text-[12px] text-[var(--ink-on-dark-subtle)]">Overdue</dt>
                    </div>
                  </dl>
                </div>
              </section>

              {/* Urgent next-up card */}
              <section
                aria-label="Next due assignment"
                className="flex flex-col justify-between rounded-[var(--radius-xl)] border border-[var(--border)] bg-[var(--ivory)] p-6 shadow-[var(--shadow-card)]"
              >
                {urgentItem ? (
                  <>
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-code text-[11px] font-medium text-[var(--amber-text)]">
                          UP NEXT · {urgentItem.course.code}
                        </span>
                        <SubmissionTypeBadge type={urgentItem.assignment.submissionType} />
                      </div>
                      <h2 className="mt-3 font-display-sm text-[22px] font-medium leading-[1.2] text-[var(--ink)]">
                        {urgentItem.assignment.title}
                      </h2>
                      <p className="mt-1.5 text-[13.5px] text-[var(--ink-muted)]">
                        {urgentItem.course.title} · {urgentItem.course.professorName}
                      </p>
                      <div className="mt-4 flex flex-wrap items-center gap-2">
                        <SubmissionStatusBadge
                          status={urgentItem.assignment.myStatus}
                          isOverdue={urgentItem.assignment.isOverdue}
                        />
                        <span className="font-code text-[11.5px] text-[var(--ink-muted)] tabular-nums">
                          Due {formatDate(urgentItem.assignment.dueDate)}
                        </span>
                      </div>
                    </div>

                    <Link
                      to={`/student/assignments/${urgentItem.assignment.id}`}
                      onClick={(e) => {
                        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                        e.preventDefault();
                        navigateWithTransition(
                          navigate,
                          `/student/assignments/${urgentItem.assignment.id}`
                        );
                      }}
                      className="press-scale mt-6 inline-flex min-h-[42px] w-full items-center justify-between rounded-[var(--radius-md)] bg-[var(--spruce-900)] px-4 text-[13.5px] font-medium text-[var(--ink-on-dark)] hover:bg-[var(--spruce-850)]"
                    >
                      <span>Open assignment</span>
                      <ArrowRight className="h-4 w-4 text-[var(--amber)]" aria-hidden="true" />
                    </Link>
                  </>
                ) : (
                  <div className="flex h-full flex-col justify-center gap-2">
                    <CheckCircle2 className="h-6 w-6 text-[var(--success)]" aria-hidden="true" />
                    <h2 className="font-display-sm text-[22px] font-medium text-[var(--ink)]">
                      All summits reached
                    </h2>
                    <p className="text-[14px] text-[var(--ink-muted)]">
                      Every published assignment across your courses is acknowledged.
                    </p>
                  </div>
                )}
              </section>
            </div>

            {/* Lead topographic sheets (asymmetric pair) */}
            {leadCourses.length > 0 ? (
              <section aria-label="Enrolled courses" className="space-y-5">
                <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
                  {leadCourses.map((c) => renderCourseCard(c, 'lead'))}
                </div>

                {restCourses.length > 0 ? (
                  <div
                    className={
                      restCourses.length === 1
                        ? 'grid grid-cols-1 gap-5'
                        : restCourses.length === 2
                          ? 'grid grid-cols-1 gap-5 sm:grid-cols-2'
                          : 'grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3'
                    }
                  >
                    {restCourses.map((c) => renderCourseCard(c, 'card'))}
                  </div>
                ) : null}
              </section>
            ) : (
              <section aria-label="Enrolled courses" className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                {restCourses.map((c) => renderCourseCard(c, 'lead'))}
              </section>
            )}
          </>
        )}
      </div>
    </div>
  );
}
