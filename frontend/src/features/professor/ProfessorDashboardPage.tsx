/**
 * Professor dashboard (/professor): courses being taught, student/assignment counts,
 * submission status breakdown (acknowledged / submitted / pending / overdue),
 * and a selective Deep Spruce overall analytics strip.
 */
import * as React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import NumberFlow from '@number-flow/react';
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  BookOpen,
  CheckCircle2,
  CircleDashed,
  Clock,
  Plus,
  Users,
} from 'lucide-react';
import { toast } from 'sonner';
import { apiRequest, ApiError } from '@/lib/api';
import { DarkPanelContours, WorkspaceHeaderContours } from '@/components/backgrounds/CartographyLayers';
import { TerrainTile } from '@/components/campus/TerrainTile';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Field, Input, Textarea } from '@/components/ui/input';
import { ProgressBar } from '@/components/ui/progress';
import { CardSkeleton, EmptyState, ErrorState } from '@/components/ui/states';
import { pluralize } from '@/lib/format';
import { navigateWithTransition } from '@/lib/viewTransition';
import type { ProfessorCourseCard, ProfessorCoursesSummary } from '@/types';

export function ProfessorDashboardPage() {
  const navigate = useNavigate();
  const [courses, setCourses] = React.useState<ProfessorCourseCard[]>([]);
  const [summary, setSummary] = React.useState<ProfessorCoursesSummary | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState('');

  const [createOpen, setCreateOpen] = React.useState(false);
  const [code, setCode] = React.useState('');
  const [title, setTitle] = React.useState('');
  const [description, setDescription] = React.useState('');
  const [creating, setCreating] = React.useState(false);

  const load = React.useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiRequest<{
        courses: ProfessorCourseCard[];
        summary: ProfessorCoursesSummary;
      }>('/courses');
      setCourses(res.courses);
      setSummary(res.summary);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load your courses.');
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    load();
  }, [load]);

  async function handleCreateCourse(e: React.FormEvent) {
    e.preventDefault();
    setCreating(true);
    try {
      await apiRequest('/courses', {
        method: 'POST',
        bodyJson: { code: code.trim(), title: title.trim(), description: description.trim() },
      });
      toast.success('Course created');
      setCode('');
      setTitle('');
      setDescription('');
      setCreateOpen(false);
      await load();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not create course.');
    } finally {
      setCreating(false);
    }
  }

  return (
    <div className="space-y-6 page-unfold">
      <header className="relative overflow-hidden border-b border-[var(--border)] bg-[var(--canvas)] px-5 pb-6 pt-7 sm:px-8">
        <WorkspaceHeaderContours />
        <div className="relative z-10 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="font-display text-[30px] font-semibold leading-[1.15] tracking-[-0.025em] text-[var(--ink)] sm:text-[34px]">
              Courses taught
            </h1>
            <p className="mt-1.5 max-w-xl text-[14.5px] text-[var(--ink-muted)]">
              Manage assignments, monitor individual and group submissions, and inspect overdue coursework per course.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              to="/professor/overview"
              className="press-scale inline-flex min-h-[40px] items-center gap-1.5 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-3.5 text-[13.5px] font-medium text-[var(--ink)] hover:border-[var(--border-strong)]"
            >
              <BarChart3 className="h-4 w-4 text-[var(--ink-muted)]" aria-hidden="true" />
              Analytics
            </Link>
            <Button variant="primary" onClick={() => setCreateOpen(true)} className="min-h-[40px]">
              <Plus className="h-4 w-4" aria-hidden="true" />
              New course
            </Button>
          </div>
        </div>
      </header>

      <div className="space-y-6 px-5 sm:px-8">
        {loading ? (
          <CardSkeleton rows={3} />
        ) : error ? (
          <ErrorState message={error} onRetry={load} />
        ) : (
          <>
            {/* Overall analytics strip */}
            {summary ? (
              <section
                aria-label="Overall teaching metrics"
                className="relative overflow-hidden rounded-[var(--radius-xl)] border border-[var(--spruce-border)] bg-[var(--spruce-900)] p-6 text-[var(--ink-on-dark)] shadow-[var(--shadow-dark-panel)]"
              >
                <DarkPanelContours />
                <div className="relative z-10 grid gap-6 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,2fr)] lg:items-center">
                  <div>
                    <span className="text-[13px] text-[var(--ink-on-dark-muted)]">
                      Overall acknowledgement rate
                    </span>
                    <div className="mt-1 font-display text-[40px] font-semibold leading-none tracking-[-0.03em] tabular-nums">
                      <NumberFlow value={summary.overallCompletionRate} suffix="%" />
                    </div>
                    <ProgressBar
                      value={summary.overallCompletionRate}
                      tone={summary.overallCompletionRate === 100 ? 'emerald' : 'amber'}
                      dark
                      label="Overall acknowledgement rate across taught courses"
                      className="mt-3.5 max-w-xs"
                    />
                  </div>

                  <dl className="grid grid-cols-2 gap-x-6 gap-y-4 border-t border-[var(--spruce-border)] pt-5 sm:grid-cols-4 lg:border-l lg:border-t-0 lg:pl-8 lg:pt-0">
                    <div>
                      <dt className="text-[12.5px] text-[var(--ink-on-dark-subtle)]">Acknowledged</dt>
                      <dd className="mt-1 font-display text-[26px] font-semibold leading-none text-[var(--success-dark)] tabular-nums">
                        <NumberFlow value={summary.acknowledged} />
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[12.5px] text-[var(--ink-on-dark-subtle)]">Submitted</dt>
                      <dd className="mt-1 font-display text-[26px] font-semibold leading-none text-[var(--amber)] tabular-nums">
                        <NumberFlow value={summary.submitted} />
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[12.5px] text-[var(--ink-on-dark-subtle)]">Pending</dt>
                      <dd className="mt-1 font-display text-[26px] font-semibold leading-none text-[var(--ink-on-dark)] tabular-nums">
                        <NumberFlow value={summary.pending} />
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[12.5px] text-[var(--ink-on-dark-subtle)]">Overdue</dt>
                      <dd className="mt-1 font-display text-[26px] font-semibold leading-none text-[var(--danger-dark)] tabular-nums">
                        <NumberFlow value={summary.overdue} />
                      </dd>
                    </div>
                  </dl>
                </div>
              </section>
            ) : null}

            {courses.length === 0 ? (
              <EmptyState
                icon={<BookOpen className="h-5 w-5" aria-hidden="true" />}
                title="No courses created yet"
                description="Create your first course to enroll students, form groups, and publish assignments."
                action={
                  <Button variant="primary" onClick={() => setCreateOpen(true)}>
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    Create course
                  </Button>
                }
              />
            ) : (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                {courses.map((course) => (
                  <Link
                    key={course.id}
                    to={`/professor/courses/${course.id}`}
                    onClick={(e) => {
                      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                      e.preventDefault();
                      navigateWithTransition(navigate, `/professor/courses/${course.id}`);
                    }}
                    className="group flex flex-col overflow-hidden rounded-[var(--radius-xl)] border border-[var(--border)] bg-[var(--surface)] p-5 transition-[border-color,background-color] duration-150 hover:border-[var(--amber-border)] hover:bg-[var(--surface-tint)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--amber)]"
                  >
                    <TerrainTile courseId={course.id} progressPct={course.completionRate} />

                    <div
                      className="mt-4 flex items-center justify-between gap-2"
                      style={{ viewTransitionName: `course-code-${course.id}` } as React.CSSProperties}
                    >
                      <span className="font-code text-[12px] font-semibold tracking-[0.04em] text-[var(--amber-text)]">
                        {course.code}
                      </span>
                      <span className="inline-flex items-center gap-1 text-[12.5px] text-[var(--ink-muted)] tabular-nums">
                        <Users className="h-3.5 w-3.5" aria-hidden="true" />
                        {pluralize(course.studentCount, 'student')}
                      </span>
                    </div>

                    <h2
                      className="mt-1 font-display text-[19px] font-semibold leading-snug tracking-[-0.015em] text-[var(--ink)]"
                      style={{ viewTransitionName: `course-title-${course.id}` } as React.CSSProperties}
                    >
                      {course.title}
                    </h2>
                    <p className="mt-1 text-[13px] text-[var(--ink-muted)] tabular-nums">
                      {pluralize(course.assignmentCount, 'assignment')} · {pluralize(course.groupCount, 'group')}
                    </p>

                    <div className="mt-4 flex flex-wrap gap-1.5">
                      <Badge tone="confirmed">
                        <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                        {course.breakdown.acknowledged} ack
                      </Badge>
                      <Badge tone="step1">
                        <Clock className="h-3 w-3" aria-hidden="true" />
                        {course.breakdown.submitted} submitted
                      </Badge>
                      <Badge tone="pending">
                        <CircleDashed className="h-3 w-3" aria-hidden="true" />
                        {course.breakdown.pending} pending
                      </Badge>
                      {course.breakdown.overdue > 0 ? (
                        <Badge tone="danger">
                          <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                          {course.breakdown.overdue} overdue
                        </Badge>
                      ) : null}
                    </div>

                    <div className="mt-auto pt-4">
                      <div className="flex items-center justify-between text-[12.5px] tabular-nums">
                        <span className="text-[var(--ink-muted)]">Acknowledgement rate</span>
                        <span className="font-semibold text-[var(--ink)]">{course.completionRate}%</span>
                      </div>
                      <ProgressBar
                        value={course.completionRate}
                        tone={course.completionRate === 100 ? 'emerald' : 'amber'}
                        label={`${course.code} acknowledgement rate`}
                        className="mt-1.5"
                      />
                      <div className="mt-3 flex items-center justify-end gap-1 text-[12.5px] font-medium text-[var(--amber-text)]">
                        Manage course
                        <ArrowRight className="h-3.5 w-3.5 transition-transform duration-150 group-hover:translate-x-0.5" aria-hidden="true" />
                      </div>
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </>
        )}
      </div>

      {/* Create course dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create course</DialogTitle>
            <DialogDescription>
              Courses organize enrolled students, course-scoped groups, and assignments.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateCourse} className="mt-5 space-y-4">
            <Field label="Course code" htmlFor="c-code">
              <Input
                id="c-code"
                required
                minLength={2}
                maxLength={24}
                placeholder="e.g. CS430"
                value={code}
                onChange={(e) => setCode(e.target.value)}
              />
            </Field>
            <Field label="Course title" htmlFor="c-title">
              <Input
                id="c-title"
                required
                minLength={3}
                maxLength={180}
                placeholder="e.g. Cloud Reliability Engineering"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </Field>
            <Field label="Description (optional)" htmlFor="c-desc">
              <Textarea
                id="c-desc"
                maxLength={2000}
                placeholder="Brief course summary."
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </Field>
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button variant="secondary" onClick={() => setCreateOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" loading={creating}>
                Create course
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
