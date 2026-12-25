/**
 * Professor analytics overview (/professor/overview).
 * Recharts stacked completion bar chart + Deep Spruce group performance panel,
 * strictly scoped to courses taught by the authenticated professor.
 */
import * as React from 'react';
import { Link } from 'react-router-dom';
import NumberFlow from '@number-flow/react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowUpRight, BookOpenCheck, ClipboardCheck } from 'lucide-react';
import { ApiError } from '@/lib/api';
import { fetchCached, getCached } from '@/lib/queryCache';
import { DarkPanelContours, WorkspaceHeaderContours } from '@/components/backgrounds/CartographyLayers';
import { ProgressBar } from '@/components/ui/progress';
import { CardSkeleton, EmptyState, ErrorState } from '@/components/ui/states';
import { pluralize } from '@/lib/format';
import type { AnalyticsOverview } from '@/types';

export function AdminOverviewPage() {
  const cached = getCached<AnalyticsOverview>('/analytics/overview');
  const [data, setData] = React.useState<AnalyticsOverview | null>(cached);
  const [loading, setLoading] = React.useState(!cached);
  const [error, setError] = React.useState('');

  const load = React.useCallback(async (force = false) => {
    if (!getCached('/analytics/overview')) setLoading(true);
    setError('');
    try {
      const res = await fetchCached<AnalyticsOverview>('/analytics/overview', { force });
      setData(res);
    } catch (err) {
      if (!getCached('/analytics/overview')) {
        setError(err instanceof ApiError ? err.message : 'Unable to load analytics.');
      }
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    load();
  }, [load]);

  const chartData = React.useMemo(() => {
    if (!data) return [];
    const shorten = (code: string | undefined, title: string) => {
      const compact = `${code ? `${code}: ` : ''}${title.split(/\s+/).slice(0, 2).join(' ')}`;
      return compact.length > 18 ? `${compact.slice(0, 16)}…` : compact;
    };
    return data.assignmentCompletion.map((a) => ({
      name: shorten(a.courseCode, a.title),
      fullTitle: `${a.courseCode ? `${a.courseCode} · ` : ''}${a.title} (${a.submissionType})`,
      Acknowledged: a.acknowledged,
      Submitted: a.submitted,
      Pending: a.pending,
    }));
  }, [data]);

  return (
    <div className="space-y-6 page-unfold">
      <header className="atlas-grid-paper relative overflow-hidden border-b border-[var(--border)] bg-[var(--canvas)] px-5 pb-7 pt-8 sm:px-9 sm:pt-10">
        <WorkspaceHeaderContours />
        <div className="relative z-10 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <div className="font-code text-[11.5px] tracking-[0.06em] text-[var(--ink-subtle)]">
              FACULTY ANALYTICS
            </div>
            <h1 className="mt-2 font-display text-[clamp(2rem,3.6vw,2.75rem)] font-medium leading-[1.08] text-[var(--ink)]">
              Completion overview.
            </h1>
            <p className="mt-1.5 max-w-xl text-[14.5px] text-[var(--ink-muted)]">
              Cross-course completion breakdown across your courses, assignments, and student teams.
            </p>
          </div>
          <Link
            to="/professor/submissions"
            className="press-scale inline-flex min-h-[40px] items-center gap-1.5 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-3.5 text-[13.5px] font-medium text-[var(--ink)] hover:border-[var(--border-strong)]"
          >
            <ClipboardCheck className="h-4 w-4 text-[var(--ink-muted)]" aria-hidden="true" />
            Tracking matrix
          </Link>
        </div>
      </header>

      <div className="space-y-6 px-5 sm:px-8">
        {loading ? (
          <CardSkeleton rows={3} />
        ) : error || !data ? (
          <ErrorState message={error || 'No analytics data returned.'} onRetry={load} />
        ) : (
          <>
            <section
              aria-label="Course submission metrics"
              className="relative overflow-hidden rounded-[var(--radius-xl)] border border-[var(--spruce-border)] bg-[var(--spruce-900)] p-6 text-[var(--ink-on-dark)] shadow-[var(--shadow-dark-panel)]"
            >
              <DarkPanelContours />
              <div className="relative z-10 grid gap-6 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,2fr)] lg:items-center">
                <div>
                  <span className="text-[13px] text-[var(--ink-on-dark-muted)]">
                    Overall acknowledgement rate
                  </span>
                  <div className="mt-1 font-display text-[42px] font-semibold leading-none tracking-[-0.03em] tabular-nums">
                    <NumberFlow value={data.summary.overallCompletionRate} suffix="%" />
                  </div>
                  <ProgressBar
                    value={data.summary.overallCompletionRate}
                    tone="amber"
                    dark
                    label="Overall course submission completion"
                    className="mt-4 max-w-xs"
                  />
                </div>

                <dl className="grid grid-cols-2 gap-x-6 gap-y-5 border-t border-[var(--spruce-border)] pt-5 sm:grid-cols-4 lg:border-l lg:border-t-0 lg:pl-8 lg:pt-0">
                  <div>
                    <dt className="text-[12.5px] text-[var(--ink-on-dark-subtle)]">Acknowledged</dt>
                    <dd className="mt-1 font-display text-[26px] font-semibold leading-none text-[var(--success-dark)] tabular-nums">
                      <NumberFlow value={data.summary.acknowledgedSubmissions} />
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[12.5px] text-[var(--ink-on-dark-subtle)]">Awaiting ack</dt>
                    <dd className="mt-1 font-display text-[26px] font-semibold leading-none text-[var(--amber)] tabular-nums">
                      <NumberFlow value={data.summary.awaitingAcknowledgement} />
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[12.5px] text-[var(--ink-on-dark-subtle)]">Students</dt>
                    <dd className="mt-1 font-display text-[26px] font-semibold leading-none tabular-nums">
                      <NumberFlow value={data.summary.totalStudents} />
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[12.5px] text-[var(--ink-on-dark-subtle)]">Groups</dt>
                    <dd className="mt-1 font-display text-[26px] font-semibold leading-none tabular-nums">
                      <NumberFlow value={data.summary.totalGroups} />
                    </dd>
                  </div>
                </dl>
              </div>
            </section>

            <div className="grid gap-6 xl:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
              <section className="rounded-[var(--radius-xl)] border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <h2 className="font-display text-[20px] font-semibold tracking-[-0.02em] text-[var(--ink)]">
                      Breakdown by assignment
                    </h2>
                    <p className="mt-1 text-[13.5px] text-[var(--ink-muted)]">
                      Stacked counts of acknowledged, submitted, and pending targets (students or groups).
                    </p>
                  </div>
                  <Link
                    to="/professor"
                    className="inline-flex shrink-0 items-center gap-1 text-[13px] font-medium text-[var(--amber-text)] hover:underline"
                  >
                    Courses
                    <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-4 text-[12.5px] text-[var(--ink-muted)]">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-[2px] bg-[var(--success)]" aria-hidden="true" />
                    Acknowledged
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-[2px] bg-[var(--amber)]" aria-hidden="true" />
                    Submitted
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-[2px] bg-[var(--chart-pending)]" aria-hidden="true" />
                    Pending
                  </span>
                </div>

                {chartData.length === 0 ? (
                  <EmptyState
                    className="mt-5"
                    icon={<BookOpenCheck className="h-5 w-5" aria-hidden="true" />}
                    title="No assignments published"
                    description="Publish an assignment inside a course to view charts."
                  />
                ) : (
                  <div className="mt-5 h-[290px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={chartData} margin={{ top: 8, right: 16, left: -8, bottom: 16 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#E4EAE5" vertical={false} />
                        <XAxis
                          dataKey="name"
                          tick={{ fill: '#4A5A52', fontSize: 11.5 }}
                          tickLine={false}
                          axisLine={{ stroke: '#DCE2DC' }}
                          interval={0}
                          height={44}
                          tickMargin={10}
                        />
                        <YAxis
                          allowDecimals={false}
                          tick={{ fill: '#4A5A52', fontSize: 12 }}
                          tickLine={false}
                          axisLine={false}
                        />
                        <Tooltip
                          cursor={{ fill: 'rgba(138, 155, 145, 0.08)' }}
                          contentStyle={{
                            backgroundColor: 'var(--spruce-950)',
                            border: '1px solid var(--spruce-border-strong)',
                            borderRadius: '8px',
                            color: 'var(--ink-on-dark)',
                            fontSize: '12.5px',
                          }}
                          labelFormatter={(_label, payload) =>
                            payload?.[0]?.payload?.fullTitle ?? String(_label)
                          }
                        />
                        <Bar isAnimationActive={false} dataKey="Acknowledged" stackId="a" fill="var(--success)" maxBarSize={44} />
                        <Bar isAnimationActive={false} dataKey="Submitted" stackId="a" fill="var(--amber)" maxBarSize={44} />
                        <Bar isAnimationActive={false} dataKey="Pending" stackId="a" fill="var(--chart-pending)" radius={[4, 4, 0, 0]} maxBarSize={44} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </section>

              <section className="relative overflow-hidden rounded-[var(--radius-xl)] border border-[var(--spruce-border)] bg-[var(--spruce-900)] p-5 text-[var(--ink-on-dark)] sm:p-6">
                <DarkPanelContours />
                <div className="relative z-10">
                  <h2 className="font-display text-[20px] font-semibold tracking-[-0.02em]">
                    Group performance
                  </h2>
                  <p className="mt-1 text-[13.5px] text-[var(--ink-on-dark-muted)]">
                    Group-assignment acknowledgements across your courses.
                  </p>
                  {data.groupPerformance.length === 0 ? (
                    <p className="mt-8 text-sm text-[var(--ink-on-dark-subtle)]">No groups formed yet.</p>
                  ) : (
                    <div className="mt-5 space-y-3.5">
                      {data.groupPerformance.map((group) => (
                        <div
                          key={group.id}
                          className="rounded-[var(--radius-lg)] border border-[var(--spruce-border)] bg-[var(--spruce-card-dim)] p-4"
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <div className="truncate font-display text-[15.5px] font-semibold">
                                {group.name}
                              </div>
                              <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[12px] text-[var(--ink-on-dark-subtle)]">
                                <span className="font-code">{group.courseCode} · {group.code}</span>
                                <span>{pluralize(group.memberCount, 'member')}</span>
                              </div>
                            </div>
                            <span className="shrink-0 font-display text-[20px] font-semibold text-[var(--success-dark)] tabular-nums">
                              {group.completionRate}%
                            </span>
                          </div>
                          <ProgressBar
                            value={group.completionRate}
                            tone={group.completionRate === 100 ? 'emerald' : 'amber'}
                            dark
                            label={`${group.name} completion`}
                            className="mt-3"
                          />
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </section>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
