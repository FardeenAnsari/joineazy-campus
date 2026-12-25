/**
 * Professor Control Center (/professor) — Terrain Atlas edition.
 * Editorial Fraunces masthead, Deep Spruce elevation strip with stacked status breakdown,
 * and topographic taught-course cards rendered immediately from SWR cache.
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
import { fetchCached, getCached, invalidateCache } from '@/lib/queryCache';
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

interface ProfCoursesPayload {
  courses: ProfessorCourseCard[];
  summary: ProfessorCoursesSummary;
}

export function ProfessorDashboardPage() {
  const navigate = useNavigate();
  const cached = getCached<ProfCoursesPayload>('/courses');
  const [courses, setCourses] = React.useState<ProfessorCourseCard[]>(cached?.courses ?? []);
  const [summary, setSummary] = React.useState<ProfessorCoursesSummary | null>(cached?.summary ?? null);
  const [loading, setLoading] = React.useState(!cached);
  const [error, setError] = React.useState('');

  const [createOpen, setCreateOpen] = React.useState(false);
  const [code, setCode] = React.useState('');
  const [title, setTitle] = React.useState('');
  const [description, setDescription] = React.useState('');
  const [creating, setCreating] = React.useState(false);

  const load = React.useCallback(async (force = false) => {
    if (!getCached('/courses')) setLoading(true);
    setError('');
    try {
      const res = await fetchCached<ProfCoursesPayload>('/courses', { force });
      setCourses(res.courses);
      setSummary(res.summary);
    } catch (err) {
      if (!getCached('/courses')) {
        setError(err instanceof ApiError ? err.message : 'Unable to load your courses.');
      }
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
      invalidateCache('/courses');
      await load(true);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not create course.');
    } finally {
      setCreating(false);
    }
  }

  return (
    <div className="page-unfold">
      <header className="atlas-grid-paper relative overflow-hidden border-b border-[var(--border)] bg-[var(--canvas)] px-5 pb-7 pt-8 sm:px-9 sm:pt-10">
        <WorkspaceHeaderContours />
        <div className="relative z-10 flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <div className="font-code text-[11.5px] tracking-[0.06em] text-[var(--ink-subtle)]">
              FACULTY CONTROL CENTER · {pluralize(courses.length, 'COURSE').toUpperCase()}
            </div>
            <h1 className="mt-2 font-display text-[clamp(2rem,3.8vw,2.9rem)] font-medium leading-[1.06] text-[var(--ink)]">
              Courses taught.
            </h1>
            <p className="mt-2 max-w-xl text-[15px] text-[var(--ink-muted)]">
              Publish assignments, audit leader acknowledgements, and surface overdue coursework across every course.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              to="/professor/overview"
              className="press-scale inline-flex min-h-[42px] items-center gap-1.5 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-4 text-[13.5px] font-medium text-[var(--ink)] hover:border-[var(--border-strong)]"
            >
              <BarChart3 className="h-4 w-4 text-[var(--ink-muted)]" aria-hidden="true" />
              Analytics
            </Link>
            <Button variant="primary" onClick={() => setCreateOpen(true)} className="min-h-[42px]">
              <Plus className="h-4 w-4" aria-hidden="true" />
              New course
            </Button>
          </div>
        </div>
      </header>

      <div className="space-y-7 px-5 pt-7 sm:px-9">
        {loading ? (
          <CardSkeleton rows={3} />
        ) : error ? (
          <ErrorState message={error} onRetry={() => load(true)} />
        ) : (
          <>
            {summary ? (
              <section
                aria-label="Overall teaching metrics"
                className="relative overflow-hidden rounded-[var(--radius-xl)] border border-[var(--spruce-border)] bg-[var(--spruce-900)] p-6 text-[var(--ink-on-dark)] shadow-[var(--shadow-dark-panel)] sm:p-7"
              >
                <DarkPanelContours />
                <div className="relative z-10 grid gap-6 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,2fr)] lg:items-center">
                  <div>
                    <span className="font-code text-[11px] tracking-[0.06em] text-[var(--amber)]">
                      ACKNOWLEDGEMENT ELEVATION
                    </span>
                    <div className="mt-2 font-display text-[clamp(2.5rem,5vw,3.5rem)] font-medium leading-none tabular-nums">
                      <NumberFlow value={summary.overallCompletionRate} suffix="%" />
                    </div>
                    <ProgressBar
                      value={summary.overallCompletionRate}
                      tone={summary.overallCompletionRate === 100 ? 'emerald' : 'amber'}
                      dark
                      label="Overall acknowledgement rate across taught courses"
                      className="mt-4 max-w-xs"
                    />
                  </div>

                  <dl className="grid grid-cols-2 gap-x-6 gap-y-5 border-t border-[var(--spruce-border)] pt-5 sm:grid-cols-4 lg:border-l lg:border-t-0 lg:pl-8 lg:pt-0">
                    <div>
                      <dt className="font-code text-[10.5px] tracking-[0.05em] text-[var(--ink-on-dark-subtle)]">
                        ACKNOWLEDGED
                      </dt>
                      <dd className="mt-1.5 font-display text-[28px] font-medium leading-none text-[var(--success-dark)] tabular-nums">
                        <NumberFlow value={summary.acknowledged} />
                      </dd>
                    </div>
                    <div>
                      <dt className="font-code text-[10.5px] tracking-[0.05em] text-[var(--ink-on-dark-subtle)]">
                        SUBMITTED
                      </dt>
                      <dd className="mt-1.5 font-display text-[28px] font-medium leading-none text-[var(--amber)] tabular-nums">
                        <NumberFlow value={summary.submitted} />
                      </dd>
                    </div>
                    <div>
                      <dt className="font-code text-[10.5px] tracking-[0.05em] text-[var(--ink-on-dark-subtle)]">
                        PENDING
                      </dt>
                      <dd className="mt-1.5 font-display text-[28px] font-medium leading-none text-[var(--ink-on-dark)] tabular-nums">
                        <NumberFlow value={summary.pending} />
                      </dd>
                    </div>
                    <div>
                      <dt className="font-code text-[10.5px] tracking-[0.05em] text-[var(--ink-on-dark-subtle)]">
                        OVERDUE
                      </dt>
                      <dd className="mt-1.5 font-display text-[28px] font-medium leading-none text-[var(--danger-dark)] tabular-nums">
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
              <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
                {courses.map((course) => {
                  const total = Math.max(1, course.breakdown.total);
                  return (
                    <Link
                      key={course.id}
                      to={`/professor/courses/${course.id}`}
                      onClick={(e) => {
                        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                        e.preventDefault();
                        navigateWithTransition(navigate, `/professor/courses/${course.id}`);
                      }}
                      className="group flex flex-col overflow-hidden rounded-[var(--radius-xl)] border border-[var(--border)] bg-[var(--surface)] transition-[border-color,background-color] duration-150 hover:border-[var(--amber-border)] hover:bg-[var(--surface-tint)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--amber)]"
                    >
                      <TerrainTile
                        courseId={course.id}
                        progressPct={course.completionRate}
                        label={course.code}
                      />

                      <div className="flex flex-1 flex-col p-5">
                        <div
                          className="flex items-center justify-between gap-2"
                          style={{ viewTransitionName: `course-code-${course.id}` } as React.CSSProperties}
                        >
                          <span className="font-code text-[11.5px] text-[var(--ink-subtle)] tabular-nums">
                            {pluralize(course.assignmentCount, 'assignment')} · {pluralize(course.groupCount, 'group')}
                          </span>
                          <span className="inline-flex items-center gap-1 font-code text-[11.5px] text-[var(--ink-muted)] tabular-nums">
                            <Users className="h-3.5 w-3.5" aria-hidden="true" />
                            {course.studentCount}
                          </span>
                        </div>

                        <h2
                          className="mt-2 font-display-sm text-[21px] font-medium leading-[1.2] text-[var(--ink)]"
                          style={{ viewTransitionName: `course-title-${course.id}` } as React.CSSProperties}
                        >
                          {course.title}
                        </h2>

                        {/* Stacked status micro-bar (GPU flex-basis via percentages, zero animation jank) */}
                        <div
                          className="mt-4 flex h-2 w-full overflow-hidden rounded-full bg-[var(--surface-subtle)]"
                          aria-hidden="true"
                        >
                          <span
                            className="bg-[var(--success)]"
                            style={{ width: `${(course.breakdown.acknowledged / total) * 100}%` }}
                          />
                          <span
                            className="bg-[var(--amber)]"
                            style={{ width: `${(course.breakdown.submitted / total) * 100}%` }}
                          />
                          <span
                            className="bg-[var(--danger)]"
                            style={{ width: `${(course.breakdown.overdue / total) * 100}%` }}
                          />
                        </div>

                        <div className="mt-3 flex flex-wrap gap-1.5">
                          <Badge tone="confirmed">
                            <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                            {course.breakdown.acknowledged} ack
                          </Badge>
                          <Badge tone="step1">
                            <Clock className="h-3 w-3" aria-hidden="true" />
                            {course.breakdown.submitted} sub
                          </Badge>
                          <Badge tone="pending">
                            <CircleDashed className="h-3 w-3" aria-hidden="true" />
                            {course.breakdown.pending} pend
                          </Badge>
                          {course.breakdown.overdue > 0 ? (
                            <Badge tone="danger">
                              <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                              {course.breakdown.overdue} late
                            </Badge>
                          ) : null}
                        </div>

                        <div className="mt-auto pt-4">
                          <div className="flex items-center justify-between gap-2 border-t border-[var(--surface-subtle)] pt-3.5 text-[12.5px]">
                            <span className="font-code font-medium text-[var(--ink)] tabular-nums">
                              {course.completionRate}% ack
                            </span>
                            <span className="inline-flex items-center gap-1 font-medium text-[var(--amber-text)]">
                              Manage sheet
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
                })}
              </div>
            )}
          </>
        )}
      </div>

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
