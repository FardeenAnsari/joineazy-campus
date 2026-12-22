/**
 * Professor (Admin) analytics overview.
 * Pairs a selective Deep Spruce (#12201B) KPI & group-performance panel with a crisp
 * Recharts stacked completion chart on the warm off-white workspace.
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
import { ArrowUpRight, BookOpenCheck, ClipboardCheck, Plus } from 'lucide-react';
import { apiRequest, ApiError } from '@/lib/api';
import { DarkPanelContours, WorkspaceHeaderContours } from '@/components/backgrounds/CartographyLayers';
import { ProgressBar } from '@/components/ui/progress';
import { CardSkeleton, EmptyState, ErrorState } from '@/components/ui/states';
import { pluralize } from '@/lib/format';
import type { AnalyticsOverview } from '@/types';

export function AdminOverviewPage() {
  const [data, setData] = React.useState<AnalyticsOverview | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState('');

  const load = React.useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiRequest<AnalyticsOverview>('/analytics/overview');
      setData(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load analytics.');
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    load();
  }, [load]);

  const chartData = React.useMemo(() => {
    if (!data) return [];
    const shortenLabel = (title: string) => {
      const words = title.split(/\s+/).filter(Boolean);
      const compact = words.slice(0, 2).join(' ');
      return compact.length > 16 ? `${compact.slice(0, 14)}...` : compact;
    };
    return data.assignmentCompletion.map((a) => ({
      name: shortenLabel(a.title),
      fullTitle: a.title,
      Confirmed: a.confirmed,
      'Step 1': a.stepOne,
      Pending: a.pending,
    }));
  }, [data]);

  return (
    <div className="space-y-6">
      <header className="relative overflow-hidden border-b border-[var(--border)] bg-[var(--canvas)] px-5 pb-6 pt-7 sm:px-8">
        <WorkspaceHeaderContours />
        <div className="relative z-10 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="font-display text-[30px] font-semibold leading-[1.15] tracking-[-0.025em] text-[var(--ink)] sm:text-[34px]">
              Faculty overview
            </h1>
            <p className="mt-1.5 max-w-xl text-[14.5px] text-[var(--ink-muted)]">
              Monitor submission completions, pending two-step checks, and studio group progress.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              to="/admin/submissions"
              className="press-scale inline-flex h-9 items-center gap-1.5 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-3.5 text-[13.5px] font-medium text-[var(--ink)] hover:border-[var(--border-strong)]"
            >
              <ClipboardCheck className="h-4 w-4 text-[var(--ink-muted)]" aria-hidden="true" />
              Tracking matrix
            </Link>
            <Link
              to="/admin/assignments?create=1"
              className="press-scale inline-flex h-9 items-center gap-1.5 rounded-[var(--radius-md)] bg-[var(--spruce-900)] px-3.5 text-[13.5px] font-medium text-[var(--ink-on-dark)] hover:bg-[var(--spruce-850)]"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              New assignment
            </Link>
          </div>
        </div>
      </header>

      <div className="space-y-6 px-5 sm:px-8">
        {loading ? (
          <CardSkeleton rows={3} />
        ) : error || !data ? (
          <ErrorState message={error || 'No analytics data returned.'} onRetry={load} />
        ) : (
          <>
            {/* Featured Deep Spruce summary panel */}
            <section
              aria-label="Campus submission metrics"
              className="relative overflow-hidden rounded-[var(--radius-xl)] border border-[var(--spruce-border)] bg-[var(--spruce-900)] p-6 text-[var(--ink-on-dark)] shadow-[var(--shadow-dark-panel)]"
            >
              <DarkPanelContours />
              <div className="relative z-10 grid gap-6 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,2fr)] lg:items-center">
                <div>
                  <span className="text-[13px] text-[var(--ink-on-dark-muted)]">Overall completion rate</span>
                  <div className="mt-1 font-display text-[42px] font-semibold leading-none tracking-[-0.03em] text-[var(--ink-on-dark)] tabular-nums">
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
                    <dt className="text-[12.5px] text-[var(--ink-on-dark-subtle)]">Confirmed</dt>
                    <dd className="mt-1 font-display text-[26px] font-semibold leading-none text-[var(--success-dark)] tabular-nums">
                      <NumberFlow value={data.summary.confirmedSubmissions} />
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[12.5px] text-[var(--ink-on-dark-subtle)]">Awaiting Step 2</dt>
                    <dd className="mt-1 font-display text-[26px] font-semibold leading-none text-[var(--amber)] tabular-nums">
                      <NumberFlow value={data.summary.awaitingFinalStep} />
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[12.5px] text-[var(--ink-on-dark-subtle)]">Active students</dt>
                    <dd className="mt-1 font-display text-[26px] font-semibold leading-none text-[var(--ink-on-dark)] tabular-nums">
                      <NumberFlow value={data.summary.totalStudents} />
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[12.5px] text-[var(--ink-on-dark-subtle)]">Project groups</dt>
                    <dd className="mt-1 font-display text-[26px] font-semibold leading-none text-[var(--ink-on-dark)] tabular-nums">
                      <NumberFlow value={data.summary.totalGroups} />
                    </dd>
                  </div>
                </dl>
              </div>
            </section>

            {/* Analytics split: clean white Recharts card + selective dark group performance panel */}
            <div className="grid gap-6 xl:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
              <section className="rounded-[var(--radius-xl)] border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <h2 className="font-display text-[20px] font-semibold tracking-[-0.02em] text-[var(--ink)]">
                      Submission breakdown by assignment
                    </h2>
                    <p className="mt-1 text-[13.5px] text-[var(--ink-muted)]">
                      Stacked counts of confirmed, step-one verified, and pending student submissions.
                    </p>
                  </div>
                  <Link
                    to="/admin/assignments"
                    className="inline-flex shrink-0 items-center gap-1 text-[13px] font-medium text-[var(--amber-text)] hover:underline"
                  >
                    Manage
                    <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </div>

                {/* Accessible legend */}
                <div className="mt-4 flex flex-wrap items-center gap-4 text-[12.5px] text-[var(--ink-muted)]">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-[2px] bg-[var(--success)]" aria-hidden="true" />
                    Confirmed
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-[2px] bg-[var(--amber)]" aria-hidden="true" />
                    Step 1 done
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
                    description="Create an assignment to start plotting student submission completions."
                  />
                ) : (
                  <div className="mt-5 h-[290px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={chartData} margin={{ top: 8, right: 16, left: -8, bottom: 16 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#E4EAE5" vertical={false} />
                        <XAxis
                          dataKey="name"
                          tick={{ fill: '#4A5A52', fontSize: 12 }}
                          tickLine={false}
                          axisLine={{ stroke: '#DCE2DC' }}
                          interval={0}
                          height={40}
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
                        <Bar dataKey="Confirmed" stackId="a" fill="var(--success)" radius={[0, 0, 0, 0]} maxBarSize={44} />
                        <Bar dataKey="Step 1" stackId="a" fill="var(--amber)" maxBarSize={44} />
                        <Bar dataKey="Pending" stackId="a" fill="var(--chart-pending)" radius={[4, 4, 0, 0]} maxBarSize={44} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </section>

              {/* Selective Dark Spruce group performance panel */}
              <section className="relative overflow-hidden rounded-[var(--radius-xl)] border border-[var(--spruce-border)] bg-[var(--spruce-900)] p-5 text-[var(--ink-on-dark)] sm:p-6">
                <DarkPanelContours />
                <div className="relative z-10">
                  <h2 className="font-display text-[20px] font-semibold tracking-[-0.02em] text-[var(--ink-on-dark)]">
                    Group performance
                  </h2>
                  <p className="mt-1 text-[13.5px] text-[var(--ink-on-dark-muted)]">
                    Completion ratio across active student studios.
                  </p>

                  {data.groupPerformance.length === 0 ? (
                    <p className="mt-8 text-sm text-[var(--ink-on-dark-subtle)]">
                      No groups have been created yet.
                    </p>
                  ) : (
                    <div className="mt-5 space-y-4">
                      {data.groupPerformance.map((group) => (
                        <div
                          key={group.id}
                          className="rounded-[var(--radius-lg)] border border-[var(--spruce-border)] bg-[var(--spruce-card-dim)] p-4"
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <div className="truncate font-display text-[15.5px] font-semibold text-[var(--ink-on-dark)]">
                                {group.name}
                              </div>
                              <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[12px] text-[var(--ink-on-dark-subtle)]">
                                <span className="font-code">{group.code}</span>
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
                          <div className="mt-2 flex items-center justify-between text-[12px] text-[var(--ink-on-dark-subtle)] tabular-nums">
                            <span>{group.confirmed} confirmed of {group.expected}</span>
                            <span>{group.pending} pending</span>
                          </div>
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
