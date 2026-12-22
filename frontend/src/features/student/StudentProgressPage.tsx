/**
 * Student group progress page.
 * Visualizes group-level completion in a dark spruce featured panel plus per-member progress bars.
 */
import * as React from 'react';
import { Link } from 'react-router-dom';
import NumberFlow from '@number-flow/react';
import { CheckCircle2, Users } from 'lucide-react';
import { apiRequest, ApiError } from '@/lib/api';
import { DarkPanelContours, WorkspaceHeaderContours } from '@/components/backgrounds/CartographyLayers';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { ProgressBar } from '@/components/ui/progress';
import { CardSkeleton, EmptyState, ErrorState } from '@/components/ui/states';
import { pluralize } from '@/lib/format';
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
    <div className="space-y-6">
      <header className="relative overflow-hidden border-b border-[var(--border)] bg-[var(--canvas)] px-5 pb-6 pt-7 sm:px-8">
        <WorkspaceHeaderContours />
        <div className="relative z-10">
          <h1 className="font-display text-[30px] font-semibold leading-[1.15] tracking-[-0.025em] text-[var(--ink)] sm:text-[34px]">
            Group progress
          </h1>
          <p className="mt-1.5 max-w-xl text-[14.5px] text-[var(--ink-muted)]">
            Track how your studio teammates are progressing across all assigned deliverables.
          </p>
        </div>
      </header>

      <div className="space-y-6 px-5 sm:px-8">
        {loading ? (
          <CardSkeleton rows={2} />
        ) : error ? (
          <ErrorState message={error} onRetry={load} />
        ) : !data?.group ? (
          <EmptyState
            icon={<Users className="h-5 w-5" aria-hidden="true" />}
            title="Join a group to track team progress"
            description="Once you create or accept a group invitation, member-by-member submission completion appears here."
            action={
              <Link
                to="/groups"
                className="press-scale inline-flex h-9 items-center rounded-[var(--radius-md)] bg-[var(--spruce-900)] px-4 text-sm font-medium text-[var(--ink-on-dark)] hover:bg-[var(--spruce-850)]"
              >
                Open Groups
              </Link>
            }
          />
        ) : (
          <>
            <section className="relative overflow-hidden rounded-[var(--radius-xl)] border border-[var(--spruce-border)] bg-[var(--spruce-900)] p-6 text-[var(--ink-on-dark)] shadow-[var(--shadow-dark-panel)]">
              <DarkPanelContours />
              <div className="relative z-10 flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
                <div>
                  <span className="font-code text-[12.5px] text-[var(--amber)]">{data.group.code}</span>
                  <h2 className="mt-1 font-display text-[26px] font-semibold tracking-[-0.025em] text-[var(--ink-on-dark)]">
                    {data.group.name}
                  </h2>
                  <p className="mt-1 text-[14px] text-[var(--ink-on-dark-muted)]">
                    {pluralize(data.group.memberCount, 'active member')} ·{' '}
                    {pluralize(data.summary.totalAssignments, 'visible assignment')}
                  </p>
                </div>

                <div className="w-full max-w-xs">
                  <div className="flex items-baseline justify-between">
                    <span className="text-[13px] text-[var(--ink-on-dark-muted)]">Team completion</span>
                    <span className="font-display text-[32px] font-semibold leading-none tracking-[-0.03em] text-[var(--success-dark)] tabular-nums">
                      <NumberFlow value={data.summary.groupCompletionRate} suffix="%" />
                    </span>
                  </div>
                  <ProgressBar
                    value={data.summary.groupCompletionRate}
                    tone="emerald"
                    dark
                    label="Team overall completion"
                    className="mt-3"
                  />
                </div>
              </div>
            </section>

            <section className="overflow-hidden rounded-[var(--radius-xl)] border border-[var(--border)] bg-[var(--surface)]">
              <div className="border-b border-[var(--border)] px-5 py-4 sm:px-6">
                <h2 className="font-display text-[19px] font-semibold tracking-[-0.015em] text-[var(--ink)]">
                  Member breakdown
                </h2>
              </div>
              <div className="divide-y divide-[var(--border)]">
                {data.members.map((m) => {
                  const pct =
                    m.totalAssignments > 0
                      ? Math.round((m.confirmedCount / m.totalAssignments) * 100)
                      : 0;
                  return (
                    <div
                      key={m.id}
                      className="grid gap-4 px-5 py-4 sm:grid-cols-[minmax(0,1fr)_minmax(200px,1.2fr)_auto] sm:items-center sm:px-6"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <Avatar name={m.fullName} color={m.avatarColor} size="md" />
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="truncate font-medium text-[var(--ink)]">{m.fullName}</span>
                            {m.memberRole === 'leader' ? <Badge tone="teal">Leader</Badge> : null}
                          </div>
                          <span className="font-code text-[12px] text-[var(--ink-muted)]">{m.studentId}</span>
                        </div>
                      </div>

                      <div>
                        <div className="flex items-center justify-between text-[12.5px] tabular-nums">
                          <span className="text-[var(--ink-muted)]">
                            {m.confirmedCount} / {m.totalAssignments} confirmed
                            {m.stepOneCount > 0 ? ` (${m.stepOneCount} at Step 1)` : ''}
                          </span>
                          <span className="font-semibold text-[var(--ink)]">{pct}%</span>
                        </div>
                        <ProgressBar
                          value={pct}
                          tone={pct === 100 ? 'emerald' : 'amber'}
                          label={`${m.fullName} completion`}
                          className="mt-1.5"
                        />
                      </div>

                      <div className="flex justify-start sm:justify-end">
                        {pct === 100 && m.totalAssignments > 0 ? (
                          <Badge tone="confirmed">
                            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                            Complete
                          </Badge>
                        ) : (
                          <Badge tone="neutral">In progress</Badge>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          </>
        )}
      </div>
    </div>
  );
}
