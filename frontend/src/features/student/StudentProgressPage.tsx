/**
 * Student progress overview across enrolled courses (/student/progress).
 */
import * as React from 'react';
import { Link } from 'react-router-dom';
import NumberFlow from '@number-flow/react';
import { ArrowRight, CheckCircle2, TrendingUp } from 'lucide-react';
import { apiRequest, ApiError } from '@/lib/api';
import { DarkPanelContours, WorkspaceHeaderContours } from '@/components/backgrounds/CartographyLayers';
import { Badge } from '@/components/ui/badge';
import { ProgressBar } from '@/components/ui/progress';
import { CardSkeleton, EmptyState, ErrorState } from '@/components/ui/states';
import type { StudentProgressResponse } from '@/types';

export function StudentProgressPage() {
  const [data, setData] = React.useState<StudentProgressResponse | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState('');

  const load = React.useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiRequest<StudentProgressResponse>('/submissions/my-progress');
      setData(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load progress.');
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="space-y-6 page-unfold">
      <header className="relative overflow-hidden border-b border-[var(--border)] bg-[var(--canvas)] px-5 pb-6 pt-7 sm:px-8">
        <WorkspaceHeaderContours />
        <div className="relative z-10">
          <h1 className="font-display text-[30px] font-semibold leading-[1.15] tracking-[-0.025em] text-[var(--ink)] sm:text-[34px]">
            Progress
          </h1>
          <p className="mt-1.5 max-w-xl text-[14.5px] text-[var(--ink-muted)]">
            Track acknowledged, submitted, pending, and overdue assignments across every enrolled course.
          </p>
        </div>
      </header>

      <div className="space-y-6 px-5 sm:px-8">
        {loading ? (
          <CardSkeleton rows={3} />
        ) : error || !data ? (
          <ErrorState message={error || 'Unable to load progress.'} onRetry={load} />
        ) : data.courses.length === 0 ? (
          <EmptyState
            icon={<TrendingUp className="h-5 w-5" aria-hidden="true" />}
            title="No courses tracked yet"
            description="Once enrolled in courses, your progress breakdown will appear here."
          />
        ) : (
          <>
            <section className="relative overflow-hidden rounded-[var(--radius-xl)] border border-[var(--spruce-border)] bg-[var(--spruce-900)] p-6 text-[var(--ink-on-dark)] shadow-[var(--shadow-dark-panel)]">
              <DarkPanelContours />
              <div className="relative z-10 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
                <div>
                  <span className="text-[13px] text-[var(--ink-on-dark-muted)]">
                    Overall completion
                  </span>
                  <div className="mt-1 font-display text-[40px] font-semibold leading-none tracking-[-0.03em] tabular-nums">
                    <NumberFlow value={data.summary.overallCompletionRate} suffix="%" />
                  </div>
                  <p className="mt-2 text-[13.5px] text-[var(--ink-on-dark-muted)] tabular-nums">
                    {data.summary.acknowledgedCount} of {data.summary.totalAssignments} assignments acknowledged
                  </p>
                </div>
                <ProgressBar
                  value={data.summary.overallCompletionRate}
                  tone={data.summary.overallCompletionRate === 100 ? 'emerald' : 'amber'}
                  dark
                  label="Overall progress"
                  className="max-w-sm"
                />
              </div>
            </section>

            <div className="grid gap-4 md:grid-cols-2">
              {data.courses.map((c) => (
                <Link
                  key={c.courseId}
                  to={`/student/courses/${c.courseId}`}
                  className="group rounded-[var(--radius-xl)] border border-[var(--border)] bg-[var(--surface)] p-5 transition-[border-color] hover:border-[var(--amber-border)]"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <span className="font-code text-[12px] font-semibold text-[var(--amber-text)]">
                        {c.code}
                      </span>
                      <h2 className="mt-0.5 font-display text-[18px] font-semibold text-[var(--ink)]">
                        {c.title}
                      </h2>
                    </div>
                    <span className="font-display text-[22px] font-semibold text-[var(--ink)] tabular-nums">
                      {c.progressPct}%
                    </span>
                  </div>

                  <ProgressBar
                    value={c.progressPct}
                    tone={c.progressPct === 100 ? 'emerald' : 'amber'}
                    label={`${c.code} progress`}
                    className="mt-3"
                  />

                  <div className="mt-3.5 flex flex-wrap items-center gap-2 text-[12px]">
                    <Badge tone="confirmed">
                      <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                      {c.acknowledgedCount} acknowledged
                    </Badge>
                    <Badge tone="step1">{c.submittedCount} submitted</Badge>
                    <Badge tone="pending">{c.pendingCount} pending</Badge>
                    {c.overdueCount > 0 ? (
                      <Badge tone="danger">{c.overdueCount} overdue</Badge>
                    ) : null}
                  </div>

                  <div className="mt-3 flex items-center justify-end gap-1 text-[12.5px] font-medium text-[var(--amber-text)]">
                    Open course
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </div>
                </Link>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
