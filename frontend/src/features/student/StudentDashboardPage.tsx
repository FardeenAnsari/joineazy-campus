/**
 * Student dashboard (/student): responsive grid of enrolled course cards
 * (1 col at 360px up to 3–4 cols on wide screens). Each card features a deterministic
 * TerrainTile contour header, course code, title, professor, next due item, and progress bar,
 * and acts as a real <Link> into that course's assignment page with View Transitions unfold.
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
import { apiRequest, ApiError } from '@/lib/api';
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

function CourseGridSkeleton() {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
      {Array.from({ length: 4 }).map((_, i) => (
        <div
          key={i}
          className="overflow-hidden rounded-[var(--radius-xl)] border border-[var(--border)] bg-[var(--surface)] p-4"
        >
          <Skeleton className="h-24 w-full" />
          <Skeleton className="mt-4 h-4 w-16" />
          <Skeleton className="mt-2 h-5 w-4/5" />
          <Skeleton className="mt-2 h-4 w-1/2" />
          <Skeleton className="mt-5 h-2 w-full" />
        </div>
      ))}
    </div>
  );
}

export function StudentDashboardPage() {
  const user = useAuthStore((s) => s.user);
  const navigate = useNavigate();
  const [courses, setCourses] = React.useState<StudentCourseCard[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState('');

  const load = React.useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiRequest<{ courses: StudentCourseCard[] }>('/courses');
      setCourses(res.courses);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load your courses.');
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    load();
  }, [load]);

  const totals = React.useMemo(() => {
    return courses.reduce(
      (acc, c) => ({
        total: acc.total + c.totalAssignments,
        ack: acc.ack + c.acknowledgedCount,
        submitted: acc.submitted + c.submittedCount,
        overdue: acc.overdue + c.overdueCount,
      }),
      { total: 0, ack: 0, submitted: 0, overdue: 0 }
    );
  }, [courses]);

  const overallPct = totals.total > 0 ? Math.round((totals.ack / totals.total) * 100) : 0;

  return (
    <div className="space-y-6 page-unfold">
      <header className="relative overflow-hidden border-b border-[var(--border)] bg-[var(--canvas)] px-5 pb-6 pt-7 sm:px-8">
        <WorkspaceHeaderContours />
        <div className="relative z-10 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0">
            <h1 className="font-display text-[30px] font-semibold leading-[1.15] tracking-[-0.025em] text-[var(--ink)] sm:text-[34px]">
              My courses
            </h1>
            <p className="mt-1.5 max-w-xl text-[14.5px] text-[var(--ink-muted)]">
              Welcome, {user?.fullName.split(' ')[0]}. Open a course to manage your team, view assignments, and track acknowledgements.
            </p>
          </div>
          <Link
            to="/student/groups"
            className="press-scale inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-3.5 text-[13.5px] font-medium text-[var(--ink)] hover:border-[var(--border-strong)]"
          >
            <Users className="h-4 w-4 text-[var(--amber-text)]" aria-hidden="true" />
            All course groups
          </Link>
        </div>
      </header>

      <div className="space-y-6 px-5 sm:px-8">
        {/* Selective Deep Spruce summary strip */}
        {!loading && !error && courses.length > 0 ? (
          <section
            aria-label="Overall semester progress"
            className="relative overflow-hidden rounded-[var(--radius-xl)] border border-[var(--spruce-border)] bg-[var(--spruce-900)] p-5 text-[var(--ink-on-dark)] shadow-[var(--shadow-dark-panel)] sm:p-6"
          >
            <DarkPanelContours />
            <div className="relative z-10 grid gap-6 md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] md:items-center">
              <div>
                <div className="flex items-baseline gap-3">
                  <span className="font-display text-[36px] font-semibold leading-none tracking-[-0.03em] text-[var(--ink-on-dark)] tabular-nums">
                    <NumberFlow value={overallPct} suffix="%" />
                  </span>
                  <span className="text-[14px] text-[var(--ink-on-dark-muted)]">
                    acknowledged across {pluralize(courses.length, 'course')}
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

              <dl className="grid grid-cols-3 gap-3 border-t border-[var(--spruce-border)] pt-4 md:border-l md:border-t-0 md:pl-6 md:pt-0">
                <div>
                  <dd className="font-display text-[22px] font-semibold text-[var(--success-dark)] tabular-nums">
                    <NumberFlow value={totals.ack} />
                  </dd>
                  <dt className="text-[12.5px] text-[var(--ink-on-dark-subtle)]">Acknowledged</dt>
                </div>
                <div>
                  <dd className="font-display text-[22px] font-semibold text-[var(--amber)] tabular-nums">
                    <NumberFlow value={totals.submitted} />
                  </dd>
                  <dt className="text-[12.5px] text-[var(--ink-on-dark-subtle)]">Submitted</dt>
                </div>
                <div>
                  <dd className="font-display text-[22px] font-semibold text-[var(--danger-dark)] tabular-nums">
                    <NumberFlow value={totals.overdue} />
                  </dd>
                  <dt className="text-[12.5px] text-[var(--ink-on-dark-subtle)]">Overdue</dt>
                </div>
              </dl>
            </div>
          </section>
        ) : null}

        {loading ? (
          <CourseGridSkeleton />
        ) : error ? (
          <ErrorState message={error} onRetry={load} />
        ) : courses.length === 0 ? (
          <EmptyState
            icon={<BookOpen className="h-5 w-5" aria-hidden="true" />}
            title="No courses enrolled yet"
            description="Your professor will enroll your student account into courses for this term."
          />
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
            {courses.map((course) => (
              <Link
                key={course.id}
                to={`/student/courses/${course.id}`}
                onClick={(e) => {
                  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                  e.preventDefault();
                  navigateWithTransition(navigate, `/student/courses/${course.id}`);
                }}
                className="group flex flex-col overflow-hidden rounded-[var(--radius-xl)] border border-[var(--border)] bg-[var(--surface)] p-4 transition-[border-color,background-color] duration-150 hover:border-[var(--amber-border)] hover:bg-[var(--surface-tint)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--amber)]"
              >
                <TerrainTile courseId={course.id} progressPct={course.progressPct} />

                <div
                  className="mt-4 flex flex-wrap items-center justify-between gap-2"
                  style={{ viewTransitionName: `course-code-${course.id}` } as React.CSSProperties}
                >
                  <span className="font-code text-[12px] font-semibold tracking-[0.04em] text-[var(--amber-text)]">
                    {course.code}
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
                  className="mt-1.5 font-display text-[17.5px] font-semibold leading-snug tracking-[-0.015em] text-[var(--ink)] group-hover:text-[var(--spruce-900)]"
                  style={{ viewTransitionName: `course-title-${course.id}` } as React.CSSProperties}
                >
                  {course.title}
                </h2>
                <p className="mt-1 truncate text-[13px] text-[var(--ink-muted)]">
                  {course.professorName}
                </p>

                {/* Next due assignment preview */}
                <div className="mt-4 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--canvas)] p-3 text-[12.5px]">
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

                {/* Progress bar pinned to card footer */}
                <div className="mt-auto pt-4">
                  <div className="flex items-center justify-between text-[12.5px] tabular-nums">
                    <span className="text-[var(--ink-muted)]">
                      {course.acknowledgedCount}/{course.totalAssignments} acknowledged
                    </span>
                    <span className="font-semibold text-[var(--ink)]">{course.progressPct}%</span>
                  </div>
                  <ProgressBar
                    value={course.progressPct}
                    tone={course.progressPct === 100 ? 'emerald' : 'amber'}
                    label={`${course.code} completion`}
                    className="mt-1.5"
                  />

                  <div className="mt-3 flex items-center justify-between gap-2 text-[12.5px] text-[var(--ink-muted)]">
                    <span className="truncate">
                      {course.myGroup ? course.myGroup.name : 'No group yet'}
                    </span>
                    <span className="inline-flex shrink-0 items-center gap-1 font-medium text-[var(--amber-text)]">
                      Open
                      <ArrowRight className="h-3.5 w-3.5 transition-transform duration-150 group-hover:translate-x-0.5" aria-hidden="true" />
                    </span>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
