/**
 * Cross-course professor submission tracking matrix (/professor/submissions).
 * Filters by course, assignment, group, and status (pending | submitted | acknowledged | overdue).
 */
import * as React from 'react';
import { useSearchParams } from 'react-router-dom';
import { ClipboardCheck, Download, Search } from 'lucide-react';
import { ApiError } from '@/lib/api';
import { fetchCached } from '@/lib/queryCache';
import { WorkspaceHeaderContours } from '@/components/backgrounds/CartographyLayers';
import { SubmissionStatusBadge, SubmissionTypeBadge } from '@/components/campus/StatusBadge';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/input';
import { CardSkeleton, EmptyState, ErrorState } from '@/components/ui/states';
import { formatDateTime, pluralize } from '@/lib/format';
import type { Assignment, Group, ProfessorCourseCard, TrackingRow } from '@/types';

export function AdminSubmissionsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [rows, setRows] = React.useState<TrackingRow[]>([]);
  const [courses, setCourses] = React.useState<ProfessorCourseCard[]>([]);
  const [assignments, setAssignments] = React.useState<Assignment[]>([]);
  const [groups, setGroups] = React.useState<Group[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState('');

  const courseId = searchParams.get('courseId') || '';
  const assignmentId = searchParams.get('assignmentId') || '';
  const groupId = searchParams.get('groupId') || '';
  const status = searchParams.get('status') || 'all';
  const query = searchParams.get('q') || '';

  const requestIdRef = React.useRef(0);

  React.useEffect(() => {
    Promise.all([
      fetchCached<{ courses: ProfessorCourseCard[] }>('/courses'),
      fetchCached<{ assignments: Assignment[] }>('/assignments'),
      fetchCached<{ groups: Group[] }>('/groups'),
    ])
      .then(([c, a, g]) => {
        setCourses(c.courses);
        setAssignments(a.assignments);
        setGroups(g.groups);
      })
      .catch(() => {});
  }, []);

  const loadRows = React.useCallback(async () => {
    const reqId = ++requestIdRef.current;
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams();
      if (courseId) qs.set('courseId', courseId);
      if (assignmentId) qs.set('assignmentId', assignmentId);
      if (groupId) qs.set('groupId', groupId);
      if (status && status !== 'all') qs.set('status', status);
      const res = await fetchCached<{ rows: TrackingRow[] }>(
        `/analytics/tracking${qs.toString() ? `?${qs.toString()}` : ''}`
      );
      if (reqId === requestIdRef.current) setRows(res.rows);
    } catch (err) {
      if (reqId === requestIdRef.current) {
        setError(err instanceof ApiError ? err.message : 'Unable to load submissions.');
      }
    } finally {
      if (reqId === requestIdRef.current) setLoading(false);
    }
  }, [courseId, assignmentId, groupId, status]);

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
        (r.groupName ?? '').toLowerCase().includes(q) ||
        (r.courseCode ?? '').toLowerCase().includes(q)
    );
  }, [rows, query]);

  function exportCsv() {
    const header = ['Course', 'Assignment', 'Type', 'Student', 'ID', 'Group', 'Status', 'Overdue', 'Submitted At', 'Acknowledged By', 'Acknowledged At', 'Note'];
    const esc = (v: unknown) => {
      const raw = String(v ?? '');
      const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
      return `"${safe.replace(/"/g, '""')}"`;
    };
    const body = filtered.map((r) =>
      [
        r.courseCode ?? '',
        r.assignmentTitle,
        r.submissionType,
        r.studentName,
        r.studentCode,
        r.groupName ?? 'Ungrouped',
        r.status,
        r.isOverdue ? 'Yes' : 'No',
        r.submittedAt ?? '',
        r.acknowledgedByName ?? '',
        r.acknowledgedAt ?? '',
        r.note,
      ]
        .map(esc)
        .join(',')
    );
    const blob = new Blob([[header.join(','), ...body].join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'joineazy-submission-report.csv';
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6 page-unfold">
      <header className="atlas-grid-paper relative overflow-hidden border-b border-[var(--border)] bg-[var(--canvas)] px-5 pb-7 pt-8 sm:px-9 sm:pt-10">
        <WorkspaceHeaderContours />
        <div className="relative z-10 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <div className="font-code text-[11.5px] tracking-[0.06em] text-[var(--ink-subtle)]">
              CROSS-COURSE LEDGER
            </div>
            <h1 className="mt-2 font-display text-[clamp(2rem,3.6vw,2.75rem)] font-medium leading-[1.08] text-[var(--ink)]">
              Submissions.
            </h1>
            <p className="mt-2 max-w-xl text-[15px] text-[var(--ink-muted)]">
              Filter student-wise and group-wise records across all courses you teach.
            </p>
          </div>
          <Button variant="secondary" disabled={filtered.length === 0} onClick={exportCsv}>
            <Download className="h-4 w-4" aria-hidden="true" />
            Export CSV
          </Button>
        </div>
      </header>

      <div className="space-y-4 px-5 sm:px-8">
        <div className="grid gap-3 rounded-[var(--radius-xl)] border border-[var(--border)] bg-[var(--surface)] p-4 md:grid-cols-2 xl:grid-cols-5">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--ink-subtle)]" aria-hidden="true" />
            <Input
              aria-label="Search students or groups"
              placeholder="Search student, ID, group..."
              value={query}
              onChange={(e) => setFilter('q', e.target.value)}
              className="pl-9"
            />
          </div>
          <Select aria-label="Filter by course" value={courseId} onChange={(e) => setFilter('courseId', e.target.value)}>
            <option value="">All courses</option>
            {courses.map((c) => (
              <option key={c.id} value={c.id}>{c.code} — {c.title}</option>
            ))}
          </Select>
          <Select aria-label="Filter by assignment" value={assignmentId} onChange={(e) => setFilter('assignmentId', e.target.value)}>
            <option value="">All assignments</option>
            {assignments.filter((a) => !courseId || a.courseId === courseId).map((a) => (
              <option key={a.id} value={a.id}>{a.title}</option>
            ))}
          </Select>
          <Select aria-label="Filter by group" value={groupId} onChange={(e) => setFilter('groupId', e.target.value)}>
            <option value="">All groups</option>
            {groups.filter((g) => !courseId || g.courseId === courseId).map((g) => (
              <option key={g.id} value={g.id}>{g.name} ({g.code})</option>
            ))}
          </Select>
          <Select aria-label="Filter by status" value={status} onChange={(e) => setFilter('status', e.target.value)}>
            <option value="all">All statuses</option>
            <option value="pending">Pending</option>
            <option value="submitted">Submitted</option>
            <option value="acknowledged">Acknowledged</option>
            <option value="overdue">Overdue</option>
          </Select>
        </div>

        <div className="flex items-center justify-between text-[13px] text-[var(--ink-muted)] tabular-nums">
          <span>Showing {pluralize(filtered.length, 'record')}</span>
          {(courseId || assignmentId || groupId || status !== 'all' || query) ? (
            <button
              type="button"
              onClick={() => setSearchParams({}, { replace: true })}
              className="cursor-pointer font-medium text-[var(--amber-text)] hover:underline"
            >
              Reset filters
            </button>
          ) : null}
        </div>

        {loading ? (
          <CardSkeleton rows={3} />
        ) : error ? (
          <ErrorState message={error} onRetry={loadRows} />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={<ClipboardCheck className="h-5 w-5" aria-hidden="true" />}
            title="No matching records"
            description="Adjust the course, assignment, group, or status filters above."
          />
        ) : (
          <div className="overflow-hidden rounded-[var(--radius-xl)] border border-[var(--border)] bg-[var(--surface)]">
            <div className="overflow-x-auto scroll-subtle">
              <table className="w-full min-w-[880px] border-collapse text-left text-[13.5px]">
                <thead>
                  <tr className="border-b border-[var(--border)] bg-[var(--canvas)] text-[12.5px] font-medium text-[var(--ink-muted)]">
                    <th className="px-5 py-3">Student</th>
                    <th className="px-4 py-3">Course / Group</th>
                    <th className="px-4 py-3">Assignment</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Acknowledged</th>
                    <th className="px-5 py-3">Note</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {filtered.map((row) => (
                    <tr key={`${row.assignmentId}-${row.studentId}`} className="align-top hover:bg-[var(--surface-hover)]">
                      <td className="px-5 py-3.5">
                        <div className="flex items-start gap-2.5">
                          <Avatar name={row.studentName} seed={row.studentEmail} color={row.avatarColor} size="sm" />
                          <div className="min-w-0">
                            <div className="font-medium text-[var(--ink)]">{row.studentName}</div>
                            <div className="font-code text-[11.5px] text-[var(--ink-muted)]">{row.studentCode}</div>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="font-code text-[11.5px] font-semibold text-[var(--amber-text)]">{row.courseCode}</div>
                        <div className="text-[13px] text-[var(--ink)]">{row.groupName ?? 'Ungrouped'}</div>
                      </td>
                      <td className="max-w-[220px] px-4 py-3.5">
                        <div className="text-[var(--ink)]">{row.assignmentTitle}</div>
                        <div className="mt-1"><SubmissionTypeBadge type={row.submissionType} /></div>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5">
                        <SubmissionStatusBadge status={row.status} isOverdue={row.isOverdue} isLate={row.isLate} />
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-[12px] text-[var(--ink-muted)] tabular-nums">
                        {row.acknowledgedAt ? `${row.acknowledgedByName} · ${formatDateTime(row.acknowledgedAt)}` : '—'}
                      </td>
                      <td className="max-w-[200px] px-5 py-3.5 text-[12.5px] text-[var(--ink-muted)]">{row.note || '—'}</td>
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
