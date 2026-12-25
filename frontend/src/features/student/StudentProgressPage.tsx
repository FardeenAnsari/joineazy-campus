/**
 * Student Progress Atlas (/student/progress).
 * Instant SWR render, Deep Spruce elevation strip, and TerrainTile mini-cards per course.
 */
import * as React from 'react';
import { Link } from 'react-router-dom';
import NumberFlow from '@number-flow/react';
import { ArrowRight, CheckCircle2, TrendingUp } from 'lucide-react';
import { ApiError } from '@/lib/api';
import { fetchCached, getCached } from '@/lib/queryCache';
import { DarkPanelContours, WorkspaceHeaderContours } from '@/components/backgrounds/CartographyLayers';
import { TerrainTile } from '@/components/campus/TerrainTile';
import { Badge } from '@/components/ui/badge';
import { ProgressBar } from '@/components/ui/progress';
import { CardSkeleton, EmptyState, ErrorState } from '@/components/ui/states';
import type { StudentProgressResponse } from '@/types';

export function StudentProgressPage() {
  const cached = getCached<StudentProgressResponse>('/submissions/my-progress');
  const [data, setData] = React.useState<StudentProgressResponse | null>(cached);
  const [loading, setLoading] = React.useState(!cached);
  const [error, setError] = React.useState('');

  const load = React.useCallback(async (force = false) => {
    if (!getCached('/submissions/my-progress')) setLoading(true);
    setError('');
    try {
      const res = await fetchCached<StudentProgressResponse>('/submissions/my-progress', { force });
      setData(res);
    } catch (err) {
      if (!getCached('/submissions/my-progress')) {
        setError(err instanceof ApiError ? err.message : 'Unable to load progress.');
      }
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="page-unfold">
      <header className="atlas-grid-paper relative overflow-hidden border-b border-[var(--border)] bg-[var(--canvas)] px-5 pb-7 pt-8 sm:px-9 sm:pt-10">
        <WorkspaceHeaderContours />
        <div className="relative z-10">
          <div className="font-code text-[11.5px] tracking-[0.06em] text-[var(--ink-subtle)]">
            ELEVATION LEDGER
          </div>
          <h1 className="mt-2 font-display text-[clamp(2rem,3.6vw,2.75rem)] font-medium leading-[1.08] text-[var(--ink)]">
            Progress across courses.
          </h1>
          <p className="mt-2 max-w-xl text-[15px] text-[var(--ink-muted)]">
            Track acknowledged, submitted, pending, and overdue work across every course sheet.
          </p>
        </div>
      </header>

      <div className="space-y-6 px-5 pt-7 sm:px-9">
        {loading ? (
          <CardSkeleton rows={3} />
        ) : error || !data ? (
          <ErrorState message={error || 'Unable to load progress.'} onRetry={() => load(true)} />
        ) : data.courses.length === 0 ? (
          <EmptyState
            icon={<TrendingUp className="h-5 w-5" aria-hidden="true" />}
            title="No courses tracked yet"
            description="Once enrolled in courses, your progress breakdown will appear here."
          />
        ) : (
          <>
            <section className="relative overflow-hidden rounded-[var(--radius-xl)] border border-[var(--spruce-border)] bg-[var(--spruce-900)] p-6 text-[var(--ink-on-dark)] shadow-[var(--shadow-dark-panel)] sm:p-7">
              <DarkPanelContours />
              <div className="relative z-10 flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
                <div>
                  <span className="font-code text-[11px] tracking-[0.06em] text-[var(--amber)]">
                    OVERALL COMPLETION
                  </span>
                  <div className="mt-2 font-display text-[clamp(2.5rem,5vw,3.5rem)] font-medium leading-none tabular-nums">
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

            <div className="grid gap-5 md:grid-cols-2">
              {data.courses.map((c) => (
                <Link
                  key={c.courseId}
                  to={`/student/courses/${c.courseId}`}
                  className="group overflow-hidden rounded-[var(--radius-xl)] border border-[var(--border)] bg-[var(--surface)] transition-[border-color] hover:border-[var(--amber-border)]"
                >
                  <TerrainTile courseId={c.courseId} progressPct={c.progressPct} label={c.code} />
                  <div className="p-5">
                    <div className="flex items-start justify-between gap-3">
                      <h2 className="font-display-sm text-[20px] font-medium leading-snug text-[var(--ink)]">
                        {c.title}
                      </h2>
                      <span className="font-code text-[18px] font-medium text-[var(--ink)] tabular-nums">
                        {c.progressPct}%
                      </span>
                    </div>

                    <ProgressBar
                      value={c.progressPct}
                      tone={c.progressPct === 100 ? 'emerald' : 'amber'}
                      label={`${c.code} progress`}
                      className="mt-3"
                    />

                    <div className="mt-4 flex flex-wrap items-center gap-2 text-[12px]">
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

                    <div className="mt-4 flex items-center justify-end gap-1 border-t border-[var(--surface-subtle)] pt-3 text-[12.5px] font-medium text-[var(--amber-text)]">
                      Open sheet
                      <ArrowRight className="h-3.5 w-3.5 transition-transform duration-150 group-hover:translate-x-0.5" aria-hidden="true" />
                    </div>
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
