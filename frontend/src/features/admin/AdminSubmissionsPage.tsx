/**
 * Admin group-wise and student-wise submission tracking matrix.
 * Includes URL-synced filters (assignment, group, status), live search, and CSV export.
 */
import * as React from 'react';
import { useSearchParams } from 'react-router-dom';
import { CheckCircle2, ClipboardCheck, Clock, Download, Search } from 'lucide-react';
import { apiRequest, ApiError } from '@/lib/api';
import { WorkspaceHeaderContours } from '@/components/backgrounds/CartographyLayers';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/input';
import { CardSkeleton, EmptyState, ErrorState } from '@/components/ui/states';
import { formatDateTime, pluralize } from '@/lib/format';
import type { Assignment, Group, TrackingRow } from '@/types';

export function AdminSubmissionsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [rows, setRows] = React.useState<TrackingRow[]>([]);
  const [assignments, setAssignments] = React.useState<Assignment[]>([]);
  const [groups, setGroups] = React.useState<Group[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState('');

  const assignmentId = searchParams.get('assignmentId') || '';
  const groupId = searchParams.get('groupId') || '';
  const status = searchParams.get('status') || 'all';
  const query = searchParams.get('q') || '';

  const loadMeta = React.useCallback(async () => {
    try {
      const [aRes, gRes] = await Promise.all([
        apiRequest<{ assignments: Assignment[] }>('/assignments'),
        apiRequest<{ groups: Group[] }>('/groups'),
      ]);
      setAssignments(aRes.assignments);
      setGroups(gRes.groups);
    } catch {
      // Main tracking fetch reports visible error state.
    }
  }, []);

  const requestIdRef = React.useRef(0);

  const loadRows = React.useCallback(async () => {
    const requestId = ++requestIdRef.current;
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams();
      if (assignmentId) qs.set('assignmentId', assignmentId);
      if (groupId) qs.set('groupId', groupId);
      if (status && status !== 'all') qs.set('status', status);
      const res = await apiRequest<{ rows: TrackingRow[] }>(
        `/analytics/tracking${qs.toString() ? `?${qs.toString()}` : ''}`
      );
      if (requestId === requestIdRef.current) setRows(res.rows);
    } catch (err) {
      if (requestId === requestIdRef.current) {
        setError(err instanceof ApiError ? err.message : 'Unable to load submissions.');
      }
    } finally {
      if (requestId === requestIdRef.current) setLoading(false);
    }
  }, [assignmentId, groupId, status]);

  React.useEffect(() => {
    loadMeta();
  }, [loadMeta]);

  React.useEffect(() => {
    loadRows();
  }, [loadRows]);

  function setFilter(key: string, value: string) {
    const next = new URLSearchParams(searchParams);
    if (!value || value === 'all') next.delete(key);
    else next.set(key, value);
    setSearchParams(next, { replace: true });
  }

  const filtered = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (r) =>
        r.studentName.toLowerCase().includes(q) ||
        r.studentEmail.toLowerCase().includes(q) ||
        r.studentCode.toLowerCase().includes(q) ||
        (r.groupName ?? '').toLowerCase().includes(q)
    );
  }, [rows, query]);

  function exportCsv() {
    const header = ['Assignment', 'Student Name', 'Student ID', 'Email', 'Group', 'Status', 'Step 1 At', 'Confirmed At', 'Note'];
    // Prefix spreadsheet formula triggers so exported notes open safely in Excel/Sheets.
    const escape = (val: string | null) => {
      const raw = String(val ?? '');
      const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
      return `"${safe.replace(/"/g, '""')}"`;
    };
    const body = filtered.map((r) =>
      [
        r.assignmentTitle,
        r.studentName,
        r.studentCode,
        r.studentEmail,
        r.groupName ?? 'Ungrouped',
        r.status,
        r.stepOneAt ?? '',
        r.confirmedAt ?? '',
        r.note,
      ]
        .map(escape)
        .join(',')
    );
    const csv = [header.join(','), ...body].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'joineazy-submission-report.csv';
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6">
      <header className="relative overflow-hidden border-b border-[var(--border)] bg-[var(--canvas)] px-5 pb-6 pt-7 sm:px-8">
        <WorkspaceHeaderContours />
        <div className="relative z-10 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="font-display text-[30px] font-semibold leading-[1.15] tracking-[-0.025em] text-[var(--ink)] sm:text-[34px]">
              Submissions
            </h1>
            <p className="mt-1.5 max-w-xl text-[14.5px] text-[var(--ink-muted)]">
              Filter student-wise and group-wise confirmation records across every assignment.
            </p>
          </div>
          <Button variant="secondary" disabled={filtered.length === 0} onClick={exportCsv}>
            <Download className="h-4 w-4" aria-hidden="true" />
            Export CSV
          </Button>
        </div>
      </header>

      <div className="space-y-4 px-5 sm:px-8">
        {/* Filter controls */}
        <div className="grid gap-3 rounded-[var(--radius-xl)] border border-[var(--border)] bg-[var(--surface)] p-4 md:grid-cols-2 xl:grid-cols-[minmax(0,1.2fr)_repeat(3,minmax(0,0.85fr))]">
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--ink-subtle)]"
              aria-hidden="true"
            />
            <Input
              aria-label="Search students or groups"
              placeholder="Search student, ID, email, or group..."
              value={query}
              onChange={(e) => setFilter('q', e.target.value)}
              className="h-9 pl-9"
            />
          </div>

          <Select
            aria-label="Filter by assignment"
            value={assignmentId}
            onChange={(e) => setFilter('assignmentId', e.target.value)}
          >
            <option value="">All assignments</option>
            {assignments.map((a) => (
              <option key={a.id} value={a.id}>
                {a.title}
              </option>
            ))}
          </Select>

          <Select
            aria-label="Filter by group"
            value={groupId}
            onChange={(e) => setFilter('groupId', e.target.value)}
          >
            <option value="">All groups</option>
            {groups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name} ({g.code})
              </option>
            ))}
          </Select>

          <Select
            aria-label="Filter by confirmation status"
            value={status}
            onChange={(e) => setFilter('status', e.target.value)}
          >
            <option value="all">All statuses</option>
            <option value="confirmed">Confirmed</option>
            <option value="step_one_verified">Step 1 done</option>
            <option value="pending">Pending</option>
          </Select>
        </div>

        <div className="flex items-center justify-between text-[13px] text-[var(--ink-muted)] tabular-nums">
          <span>Showing {pluralize(filtered.length, 'record')}</span>
          {(assignmentId || groupId || status !== 'all' || query) ? (
            <button
              type="button"
              onClick={() => setSearchParams({}, { replace: true })}
              className="font-medium text-[var(--amber-text)] hover:underline cursor-pointer"
            >
              Reset filters
            </button>
          ) : null}
        </div>

        {/* Clean high-readability white data table (zero decorative background behind rows) */}
        {loading ? (
          <CardSkeleton rows={3} />
        ) : error ? (
          <ErrorState message={error} onRetry={loadRows} />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={<ClipboardCheck className="h-5 w-5" aria-hidden="true" />}
            title="No matching submission records"
            description="Try broadening the assignment, group, or status filters above."
          />
        ) : (
          <div className="overflow-hidden rounded-[var(--radius-xl)] border border-[var(--border)] bg-[var(--surface)]">
            <div className="overflow-x-auto scroll-subtle">
              <table className="w-full min-w-[820px] border-collapse text-left text-[13.5px]">
                <thead>
                  <tr className="border-b border-[var(--border)] bg-[var(--canvas)] text-[12.5px] font-medium text-[var(--ink-muted)]">
                    <th className="px-5 py-3">Student</th>
                    <th className="px-4 py-3">Group</th>
                    <th className="px-4 py-3">Assignment</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Confirmed at</th>
                    <th className="px-5 py-3">Note</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {filtered.map((row) => (
                    <tr
                      key={`${row.assignmentId}-${row.studentId}`}
                      className="align-top hover:bg-[var(--surface-hover)]"
                    >
                      <td className="px-5 py-3.5">
                        <div className="flex min-w-0 items-start gap-2.5">
                          <Avatar name={row.studentName} color={row.avatarColor} size="sm" />
                          <div className="min-w-0">
                            <div className="font-medium text-[var(--ink)]">{row.studentName}</div>
                            <div className="font-code text-[11.5px] text-[var(--ink-muted)]">
                              {row.studentCode}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3.5">
                        {row.groupName ? (
                          <div>
                            <div className="font-medium text-[var(--ink)]">{row.groupName}</div>
                            <div className="font-code text-[11.5px] text-[var(--ink-muted)]">
                              {row.groupCode}
                            </div>
                          </div>
                        ) : (
                          <span className="text-[13px] text-[var(--ink-subtle)]">Ungrouped</span>
                        )}
                      </td>
                      <td className="max-w-[230px] px-4 py-3.5 text-[var(--ink)]">
                        {row.assignmentTitle}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5">
                        {row.status === 'confirmed' ? (
                          <Badge tone="confirmed">
                            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                            Confirmed
                          </Badge>
                        ) : row.status === 'step_one_verified' ? (
                          <Badge tone="step1">
                            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                            Step 1 done
                          </Badge>
                        ) : (
                          <Badge tone="pending">Pending</Badge>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-[12.5px] text-[var(--ink-muted)] tabular-nums">
                        {row.confirmedAt ? formatDateTime(row.confirmedAt) : '—'}
                      </td>
                      <td className="max-w-[220px] px-5 py-3.5 text-[12.5px] text-[var(--ink-muted)]">
                        {row.note ? row.note : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
