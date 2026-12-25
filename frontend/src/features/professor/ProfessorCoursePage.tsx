/**
 * Professor course management view (/professor/courses/:id).
 * Tabs: Assignments CRUD (with Individual/Group toggle locked after submissions),
 * Status-filtered Tracking table (pending | submitted | acknowledged | overdue + group filter + CSV export),
 * and Course Groups overview. Destructive actions require explicit confirmation dialogs.
 */
import * as React from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  BookOpenCheck,
  ClipboardCheck,
  Crown,
  Download,
  ExternalLink,
  Pencil,
  Plus,
  Search,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import { toast } from 'sonner';
import { apiRequest, ApiError } from '@/lib/api';
import { fetchCached, getCached, invalidateCache } from '@/lib/queryCache';
import { WorkspaceHeaderContours } from '@/components/backgrounds/CartographyLayers';
import { DeadlineHorizon } from '@/components/campus/DeadlineHorizon';
import { TerrainTile } from '@/components/campus/TerrainTile';
import { SubmissionStatusBadge, SubmissionTypeBadge } from '@/components/campus/StatusBadge';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Field, Input, Select, Textarea } from '@/components/ui/input';
import { ProgressBar } from '@/components/ui/progress';
import { CardSkeleton, EmptyState, ErrorState } from '@/components/ui/states';
import { formatDateTime, pluralize, toDatetimeLocalValue } from '@/lib/format';
import type {
  Assignment,
  CourseBreakdown,
  CourseDetail,
  Group,
  SubmissionType,
  TrackingRow,
} from '@/types';

type TabKey = 'assignments' | 'tracking' | 'groups';
type StatusFilter = 'all' | 'pending' | 'submitted' | 'acknowledged' | 'overdue';

interface AssignmentForm {
  title: string;
  description: string;
  dueDateLocal: string;
  onedriveUrl: string;
  submissionType: SubmissionType;
  targetScope: 'all' | 'groups';
  targetGroupIds: string[];
}

function emptyAssignmentForm(): AssignmentForm {
  return {
    title: '',
    description: '',
    dueDateLocal: toDatetimeLocalValue(),
    onedriveUrl: 'https://onedrive.live.com/?id=',
    submissionType: 'individual',
    targetScope: 'all',
    targetGroupIds: [],
  };
}

export function ProfessorCoursePage() {
  const { id: courseId } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const activeTab = (searchParams.get('tab') as TabKey) || 'assignments';
  const statusFilter = (searchParams.get('status') as StatusFilter) || 'all';
  const assignmentFilter = searchParams.get('assignmentId') || '';
  const groupFilter = searchParams.get('groupId') || '';

  const cachedCourse = courseId
    ? getCached<{ course: CourseDetail; assignments: Assignment[] }>(`/courses/${courseId}`)
    : null;
  const cachedGroups = courseId
    ? getCached<{ groups: Group[] }>(`/courses/${courseId}/groups`)
    : null;

  const [course, setCourse] = React.useState<CourseDetail | null>(cachedCourse?.course ?? null);
  const [assignments, setAssignments] = React.useState<Assignment[]>(cachedCourse?.assignments ?? []);
  const [groups, setGroups] = React.useState<Group[]>(cachedGroups?.groups ?? []);
  const [trackingRows, setTrackingRows] = React.useState<TrackingRow[]>([]);
  const [trackingCounts, setTrackingCounts] = React.useState<CourseBreakdown>({
    total: 0,
    acknowledged: 0,
    submitted: 0,
    pending: 0,
    overdue: 0,
  });
  const [query, setQuery] = React.useState('');

  const [loading, setLoading] = React.useState(!cachedCourse);
  const [trackingLoading, setTrackingLoading] = React.useState(false);
  const [error, setError] = React.useState('');

  // Assignment create/edit dialog
  const [sheetOpen, setSheetOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<Assignment | null>(null);
  const [form, setForm] = React.useState<AssignmentForm>(emptyAssignmentForm);
  const [formError, setFormError] = React.useState('');
  const [saving, setSaving] = React.useState(false);

  // Enroll student dialog
  const [enrollOpen, setEnrollOpen] = React.useState(false);
  const [enrollInput, setEnrollInput] = React.useState('');
  const [enrolling, setEnrolling] = React.useState(false);

  // Destructive confirms
  const [deleteAsgn, setDeleteAsgn] = React.useState<Assignment | null>(null);
  const [deleteCourseOpen, setDeleteCourseOpen] = React.useState(false);
  const [deleting, setDeleting] = React.useState(false);

  const loadCourse = React.useCallback(async (force = false) => {
    if (!courseId) return;
    if (!getCached(`/courses/${courseId}`)) setLoading(true);
    setError('');
    try {
      const [cRes, gRes] = await Promise.all([
        fetchCached<{ course: CourseDetail; assignments: Assignment[] }>(`/courses/${courseId}`, { force }),
        fetchCached<{ groups: Group[] }>(`/courses/${courseId}/groups`, { force }),
      ]);
      setCourse(cRes.course);
      setAssignments(cRes.assignments);
      setGroups(gRes.groups);
      if (force) invalidateCache('/courses');
    } catch (err) {
      if (!getCached(`/courses/${courseId}`)) {
        setError(err instanceof ApiError ? err.message : 'Unable to load course.');
      }
    } finally {
      setLoading(false);
    }
  }, [courseId]);

  const loadTracking = React.useCallback(async () => {
    if (!courseId) return;
    setTrackingLoading(true);
    try {
      const qs = new URLSearchParams();
      if (assignmentFilter) qs.set('assignmentId', assignmentFilter);
      if (groupFilter) qs.set('groupId', groupFilter);
      if (statusFilter && statusFilter !== 'all') qs.set('status', statusFilter);
      const res = await apiRequest<{ rows: TrackingRow[]; counts: CourseBreakdown }>(
        `/courses/${courseId}/tracking${qs.toString() ? `?${qs.toString()}` : ''}`
      );
      setTrackingRows(res.rows);
      setTrackingCounts(res.counts);
    } catch {
      toast.error('Could not load submission tracking.');
    } finally {
      setTrackingLoading(false);
    }
  }, [courseId, assignmentFilter, groupFilter, statusFilter]);

  React.useEffect(() => {
    loadCourse();
  }, [loadCourse]);

  React.useEffect(() => {
    if (activeTab === 'tracking') loadTracking();
  }, [activeTab, loadTracking]);

  function updateParam(key: string, value: string) {
    const next = new URLSearchParams(searchParams);
    if (!value || value === 'all' || (key === 'tab' && value === 'assignments')) next.delete(key);
    else next.set(key, value);
    setSearchParams(next, { replace: true });
  }

  function openCreate() {
    setEditing(null);
    setForm(emptyAssignmentForm());
    setFormError('');
    setSheetOpen(true);
  }

  function openEdit(a: Assignment) {
    setEditing(a);
    setForm({
      title: a.title,
      description: a.description,
      dueDateLocal: toDatetimeLocalValue(a.dueDate),
      onedriveUrl: a.onedriveUrl,
      submissionType: a.submissionType,
      targetScope: a.targetScope,
      targetGroupIds: (a.targetGroups ?? []).map((g) => g.id),
    });
    setFormError('');
    setSheetOpen(true);
  }

  async function handleSaveAssignment(e: React.FormEvent) {
    e.preventDefault();
    if (!courseId) return;
    setFormError('');

    if (form.targetScope === 'groups' && form.targetGroupIds.length === 0) {
      setFormError('Select at least one group when targeting specific groups.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        title: form.title.trim(),
        description: form.description.trim(),
        dueDate: new Date(form.dueDateLocal).toISOString(),
        onedriveUrl: form.onedriveUrl.trim(),
        submissionType: form.submissionType,
        targetScope: form.targetScope,
        targetGroupIds: form.targetScope === 'groups' ? form.targetGroupIds : [],
      };
      if (editing) {
        await apiRequest(`/assignments/${editing.id}`, {
          method: 'PUT',
          bodyJson: { ...payload, courseId },
        });
        toast.success('Assignment updated');
      } else {
        await apiRequest(`/courses/${courseId}/assignments`, {
          method: 'POST',
          bodyJson: payload,
        });
        toast.success('Assignment published');
      }
      setSheetOpen(false);
      invalidateCache('/analytics');
      await loadCourse(true);
      if (activeTab === 'tracking') await loadTracking();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Unable to save assignment.');
    } finally {
      setSaving(false);
    }
  }

  async function confirmDeleteAssignment() {
    if (!deleteAsgn) return;
    setDeleting(true);
    try {
      await apiRequest(`/assignments/${deleteAsgn.id}`, { method: 'DELETE' });
      toast.success('Assignment deleted');
      setDeleteAsgn(null);
      invalidateCache('/analytics');
      await loadCourse(true);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Delete failed.');
    } finally {
      setDeleting(false);
    }
  }

  async function confirmDeleteCourse() {
    if (!courseId) return;
    setDeleting(true);
    try {
      await apiRequest(`/courses/${courseId}`, { method: 'DELETE' });
      invalidateCache('/courses');
      invalidateCache('/analytics');
      toast.success('Course deleted');
      navigate('/professor', { replace: true });
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Delete failed.');
    } finally {
      setDeleting(false);
    }
  }

  async function handleEnroll(e: React.FormEvent) {
    e.preventDefault();
    if (!courseId || !enrollInput.trim()) return;
    setEnrolling(true);
    try {
      const res = await apiRequest<{ student: { fullName: string } }>(`/courses/${courseId}/enroll`, {
        method: 'POST',
        bodyJson: { identifier: enrollInput.trim() },
      });
      toast.success(`Enrolled ${res.student.fullName}`);
      setEnrollInput('');
      setEnrollOpen(false);
      invalidateCache('/analytics');
      await loadCourse(true);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not enroll student.');
    } finally {
      setEnrolling(false);
    }
  }

  const filteredRows = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return trackingRows;
    return trackingRows.filter(
      (r) =>
        r.studentName.toLowerCase().includes(q) ||
        r.studentCode.toLowerCase().includes(q) ||
        r.studentEmail.toLowerCase().includes(q) ||
        (r.groupName ?? '').toLowerCase().includes(q)
    );
  }, [trackingRows, query]);

  function exportCsv() {
    const header = [
      'Assignment',
      'Type',
      'Student',
      'Student ID',
      'Group',
      'Status',
      'Overdue',
      'Submitted By',
      'Submitted At',
      'Acknowledged By',
      'Acknowledged At',
      'Note',
    ];
    const esc = (v: unknown) => {
      const raw = String(v ?? '');
      const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
      return `"${safe.replace(/"/g, '""')}"`;
    };
    const body = filteredRows.map((r) =>
      [
        r.assignmentTitle,
        r.submissionType,
        r.studentName,
        r.studentCode,
        r.groupName ?? 'Ungrouped',
        r.status,
        r.isOverdue ? 'Yes' : 'No',
        r.submittedByName ?? '',
        r.submittedAt ?? '',
        r.acknowledgedByName ?? '',
        r.acknowledgedAt ?? '',
        r.note,
      ]
        .map(esc)
        .join(',')
    );
    const blob = new Blob([[header.join(','), ...body].join('\n')], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${course?.code ?? 'course'}-tracking.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  const STATUS_CHIPS: Array<{ value: StatusFilter; label: string; count: number }> = [
    { value: 'all', label: 'All', count: trackingCounts.total },
    { value: 'pending', label: 'Pending', count: trackingCounts.pending },
    { value: 'submitted', label: 'Submitted', count: trackingCounts.submitted },
    { value: 'acknowledged', label: 'Acknowledged', count: trackingCounts.acknowledged },
    { value: 'overdue', label: 'Overdue', count: trackingCounts.overdue },
  ];

  const totalAckPct =
    trackingCounts.total > 0
      ? Math.round((trackingCounts.acknowledged / trackingCounts.total) * 100)
      : course?.progressPct ?? 0;

  return (
    <div className="page-unfold">
      {course ? (
        <TerrainTile
          courseId={course.id}
          progressPct={totalAckPct}
          label={course.code}
          variant="banner"
        />
      ) : null}
      <header className="atlas-grid-paper relative overflow-hidden border-b border-[var(--border)] bg-[var(--canvas)] px-5 pb-6 pt-6 sm:px-9">
        <WorkspaceHeaderContours />
        <div className="relative z-10">
          <Link
            to="/professor"
            className="inline-flex min-h-[38px] items-center gap-1.5 text-[13px] font-medium text-[var(--ink-muted)] hover:text-[var(--ink)]"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            All taught courses
          </Link>

          {course ? (
            <div className="mt-3 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
              <div className="min-w-0">
                <div
                  className="flex flex-wrap items-center gap-2 font-code text-[12px]"
                  style={{ viewTransitionName: `course-code-${course.id}` } as React.CSSProperties}
                >
                  <span className="font-semibold text-[var(--amber-text)]">{course.code}</span>
                  <span className="text-[var(--ink-muted)] tabular-nums">
                    {pluralize(course.studentCount, 'student')} · {pluralize(course.groupCount, 'group')}
                  </span>
                </div>
                <h1
                  className="mt-1.5 font-display text-[clamp(1.9rem,3.6vw,2.75rem)] font-medium leading-[1.08] text-[var(--ink)]"
                  style={{ viewTransitionName: `course-title-${course.id}` } as React.CSSProperties}
                >
                  {course.title}
                </h1>
              </div>

              <div className="flex w-full items-center gap-2 lg:w-auto">
                <Button
                  variant="secondary"
                  onClick={() => setEnrollOpen(true)}
                  className="min-h-[40px] flex-1 whitespace-nowrap px-3 text-[13px] lg:flex-none lg:px-4"
                >
                  <UserPlus className="h-4 w-4 shrink-0" aria-hidden="true" />
                  Enroll
                </Button>
                <Button
                  variant="primary"
                  onClick={openCreate}
                  className="min-h-[40px] flex-1 whitespace-nowrap px-3 text-[13px] lg:flex-none lg:px-4"
                >
                  <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
                  New assignment
                </Button>
                <Button
                  variant="danger"
                  size="icon"
                  aria-label="Delete course"
                  onClick={() => setDeleteCourseOpen(true)}
                  className="h-10 w-10 shrink-0"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </Button>
              </div>
            </div>
          ) : null}

          {/* Tab bar — single row at 360px mobile */}
          <div
            role="tablist"
            aria-label="Course management views"
            className="mt-6 flex w-full rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] p-1 sm:inline-flex sm:w-auto"
          >
            {(
              [
                ['assignments', 'Assignments', BookOpenCheck],
                ['tracking', 'Tracking', ClipboardCheck],
                ['groups', 'Groups', Users],
              ] as const
            ).map(([key, label, Icon]) => {
              const active = activeTab === key;
              return (
                <button
                  key={key}
                  role="tab"
                  type="button"
                  aria-selected={active}
                  onClick={() => updateParam('tab', key)}
                  className={`press-scale inline-flex min-h-[38px] flex-1 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-[var(--radius-sm)] px-2 text-[12.5px] font-medium transition-colors sm:flex-none sm:px-3.5 sm:text-[13.5px] ${
                    active
                      ? 'bg-[var(--spruce-900)] text-[var(--ink-on-dark)]'
                      : 'text-[var(--ink-muted)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" aria-hidden="true" />
                  {label}
                </button>
              );
            })}
          </div>
        </div>
      </header>

      <div className="px-5 sm:px-8">
        {loading ? (
          <CardSkeleton rows={3} />
        ) : error || !course ? (
          <ErrorState message={error || 'Unable to load course.'} onRetry={loadCourse} />
        ) : activeTab === 'assignments' ? (
          assignments.length === 0 ? (
            <EmptyState
              icon={<BookOpenCheck className="h-5 w-5" aria-hidden="true" />}
              title="No assignments yet"
              description="Publish an individual or group assignment with an OneDrive folder link."
              action={
                <Button variant="primary" onClick={openCreate}>
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  New assignment
                </Button>
              }
            />
          ) : (
            <div className="space-y-3.5">
              {assignments.map((a) => {
                const expected = a.stats?.expectedCount ?? 0;
                const ack = a.stats?.acknowledgedCount ?? 0;
                const submitted = a.stats?.submittedCount ?? 0;
                const overdue = a.stats?.overdueCount ?? 0;
                const pct = expected > 0 ? Math.round((ack / expected) * 100) : 0;

                return (
                  <article
                    key={a.id}
                    className="rounded-[var(--radius-xl)] border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6"
                  >
                    <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <SubmissionTypeBadge type={a.submissionType} />
                          <Badge tone="neutral">
                            {a.targetScope === 'all'
                              ? a.submissionType === 'group'
                                ? 'All groups'
                                : 'All enrolled'
                              : `${(a.targetGroups ?? []).map((g) => g.name).join(', ')}`}
                          </Badge>
                          {overdue > 0 ? (
                            <Badge tone="danger">{overdue} overdue</Badge>
                          ) : null}
                        </div>

                        <h2 className="mt-2.5 font-display text-[20px] font-semibold tracking-[-0.015em] text-[var(--ink)]">
                          {a.title}
                        </h2>
                        <p className="mt-1 max-w-[72ch] text-[14px] text-[var(--ink-muted)]">
                          {a.description}
                        </p>
                        <a
                          href={a.onedriveUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="mt-2 inline-flex max-w-full items-center gap-1.5 break-all font-code text-[12.5px] text-[var(--amber-text)] hover:underline"
                        >
                          <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          {a.onedriveUrl}
                        </a>
                      </div>

                      <div className="flex shrink-0 flex-wrap items-center gap-2">
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => {
                            const next = new URLSearchParams();
                            next.set('tab', 'tracking');
                            next.set('assignmentId', a.id);
                            setSearchParams(next, { replace: true });
                          }}
                        >
                          Track
                        </Button>
                        <Button variant="secondary" size="sm" onClick={() => openEdit(a)}>
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                          Edit
                        </Button>
                        <Button variant="danger" size="sm" onClick={() => setDeleteAsgn(a)}>
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          Delete
                        </Button>
                      </div>
                    </div>

                    <DeadlineHorizon
                      createdAt={a.createdAt}
                      dueDate={a.dueDate}
                      acknowledged={expected > 0 && ack === expected}
                      className="mt-4"
                    />

                    <div className="mt-4 border-t border-[var(--border)] pt-4">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[12.5px] tabular-nums">
                        <span className="text-[var(--ink-muted)]">
                          {ack} of {expected} {a.submissionType === 'group' ? 'groups' : 'students'} acknowledged
                          {submitted > 0 ? ` · ${submitted} awaiting leader ack` : ''}
                        </span>
                        <span className="font-semibold text-[var(--ink)]">{pct}%</span>
                      </div>
                      <ProgressBar
                        value={pct}
                        tone={pct === 100 ? 'emerald' : 'amber'}
                        label={`Completion for ${a.title}`}
                        className="mt-1.5"
                      />
                    </div>
                  </article>
                );
              })}
            </div>
          )
        ) : activeTab === 'tracking' ? (
          <div className="space-y-4">
            {/* Status filter chips — single horizontally scrollable rail on mobile */}
            <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
              <div
                className="scroll-subtle -mx-5 flex flex-nowrap gap-1.5 overflow-x-auto px-5 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0"
                role="group"
                aria-label="Filter by status"
              >
                {STATUS_CHIPS.map((chip) => {
                  const active = statusFilter === chip.value;
                  return (
                    <button
                      key={chip.value}
                      type="button"
                      onClick={() => updateParam('status', chip.value)}
                      className={`press-scale inline-flex min-h-[38px] shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 text-[13px] font-medium transition-colors tabular-nums ${
                        active
                          ? 'border-[var(--spruce-900)] bg-[var(--spruce-900)] text-[var(--ink-on-dark)]'
                          : 'border-[var(--border)] bg-[var(--surface)] text-[var(--ink-muted)] hover:border-[var(--border-strong)] hover:text-[var(--ink)]'
                      }`}
                    >
                      {chip.label}
                      <span
                        className={`rounded-full px-1.5 py-0.5 text-[11px] font-semibold ${
                          active
                            ? 'bg-[var(--spruce-850)] text-[var(--amber)]'
                            : 'bg-[var(--surface-subtle)] text-[var(--ink)]'
                        }`}
                      >
                        {chip.count}
                      </span>
                    </button>
                  );
                })}
              </div>

              <Button variant="secondary" disabled={filteredRows.length === 0} onClick={exportCsv}>
                <Download className="h-4 w-4" aria-hidden="true" />
                Export CSV
              </Button>
            </div>

            <div className="grid gap-3 rounded-[var(--radius-xl)] border border-[var(--border)] bg-[var(--surface)] p-4 md:grid-cols-3">
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--ink-subtle)]"
                  aria-hidden="true"
                />
                <Input
                  aria-label="Search students or groups"
                  placeholder="Search student, ID, or group..."
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  className="pl-9"
                />
              </div>
              <Select
                aria-label="Filter by assignment"
                value={assignmentFilter}
                onChange={(e) => updateParam('assignmentId', e.target.value)}
              >
                <option value="">All assignments</option>
                {assignments.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.title} ({a.submissionType})
                  </option>
                ))}
              </Select>
              <Select
                aria-label="Filter by group"
                value={groupFilter}
                onChange={(e) => updateParam('groupId', e.target.value)}
              >
                <option value="">All groups</option>
                {groups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name} ({g.code})
                  </option>
                ))}
              </Select>
            </div>

            {trackingLoading ? (
              <CardSkeleton rows={3} />
            ) : filteredRows.length === 0 ? (
              <EmptyState
                icon={<ClipboardCheck className="h-5 w-5" aria-hidden="true" />}
                title="No matching rows"
                description="Try adjusting the status chip, assignment, group, or search text."
              />
            ) : (
              <>
                {/* Mobile responsive card list (zero horizontal overflow) */}
                <ul className="space-y-3 md:hidden">
                  {filteredRows.map((row) => (
                    <li
                      key={`${row.assignmentId}-${row.studentId}`}
                      className="rounded-[var(--radius-xl)] border border-[var(--border)] bg-[var(--surface)] p-4"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <Avatar name={row.studentName} seed={row.studentEmail} color={row.avatarColor} size="sm" />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 text-[14px] font-medium text-[var(--ink)]">
                              <span className="truncate">{row.studentName}</span>
                              {row.isGroupLeader ? (
                                <Crown className="h-3.5 w-3.5 shrink-0 text-[var(--amber-text)]" aria-label="Group leader" />
                              ) : null}
                            </div>
                            <div className="font-code text-[11px] text-[var(--ink-muted)]">
                              {row.studentCode}
                              {row.groupName ? ` · ${row.groupName}` : ' · Ungrouped'}
                            </div>
                          </div>
                        </div>
                        <SubmissionStatusBadge
                          status={row.status}
                          isOverdue={row.isOverdue}
                          isLate={row.isLate}
                        />
                      </div>

                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--surface-subtle)] pt-3 text-[12.5px]">
                        <span className="font-medium text-[var(--ink)]">{row.assignmentTitle}</span>
                        <SubmissionTypeBadge type={row.submissionType} />
                      </div>

                      {row.submittedAt || row.acknowledgedAt ? (
                        <div className="mt-2 space-y-0.5 text-[12px] text-[var(--ink-muted)] tabular-nums">
                          {row.submittedAt ? (
                            <div>
                              Sub: {row.submittedByName} · {formatDateTime(row.submittedAt)}
                            </div>
                          ) : null}
                          {row.acknowledgedAt ? (
                            <div className="text-[var(--success)]">
                              Ack: {row.acknowledgedByName} · {formatDateTime(row.acknowledgedAt)}
                            </div>
                          ) : null}
                        </div>
                      ) : null}
                      {row.joinedAfterAck ? (
                        <div className="mt-1.5 text-[11.5px] font-medium text-[var(--amber-text)]">
                          Joined after acknowledgement
                        </div>
                      ) : null}
                      {row.note ? (
                        <p className="mt-2 text-[12.5px] text-[var(--ink-muted)]">{row.note}</p>
                      ) : null}
                    </li>
                  ))}
                </ul>

                {/* Desktop hairline ledger table */}
                <div className="hidden overflow-hidden rounded-[var(--radius-xl)] border border-[var(--border)] bg-[var(--surface)] md:block">
                  <div className="overflow-x-auto scroll-subtle">
                    <table className="w-full min-w-[860px] border-collapse text-left text-[13.5px]">
                      <thead>
                        <tr className="border-b border-[var(--border)] bg-[var(--ivory)] font-code text-[11px] font-medium tracking-[0.04em] text-[var(--ink-subtle)]">
                          <th className="px-5 py-3">STUDENT</th>
                          <th className="px-4 py-3">GROUP</th>
                          <th className="px-4 py-3">ASSIGNMENT</th>
                          <th className="px-4 py-3">STATUS</th>
                          <th className="px-4 py-3">TIMESTAMPS</th>
                          <th className="px-5 py-3">NOTE</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border)]">
                        {filteredRows.map((row) => (
                          <tr
                            key={`${row.assignmentId}-${row.studentId}`}
                            className="align-top hover:bg-[var(--surface-hover)]"
                          >
                            <td className="whitespace-nowrap px-5 py-3.5">
                              <div className="flex items-start gap-2.5">
                                <Avatar name={row.studentName} seed={row.studentEmail} color={row.avatarColor} size="sm" />
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5 font-medium text-[var(--ink)]">
                                    <span>{row.studentName}</span>
                                    {row.isGroupLeader ? (
                                      <Crown className="h-3.5 w-3.5 shrink-0 text-[var(--amber-text)]" aria-label="Group leader" />
                                    ) : null}
                                  </div>
                                  <div className="font-code text-[11.5px] text-[var(--ink-muted)]">
                                    {row.studentCode}
                                  </div>
                                </div>
                              </div>
                            </td>
                            <td className="whitespace-nowrap px-4 py-3.5">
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
                            <td className="max-w-[210px] px-4 py-3.5">
                              <div className="text-[var(--ink)]">{row.assignmentTitle}</div>
                              <div className="mt-1">
                                <SubmissionTypeBadge type={row.submissionType} />
                              </div>
                            </td>
                            <td className="whitespace-nowrap px-4 py-3.5">
                              <SubmissionStatusBadge
                                status={row.status}
                                isOverdue={row.isOverdue}
                                isLate={row.isLate}
                              />
                              {row.joinedAfterAck ? (
                                <div className="mt-1 text-[11px] font-medium text-[var(--amber-text)]">
                                  Joined after ack
                                </div>
                              ) : null}
                            </td>
                            <td className="whitespace-nowrap px-4 py-3.5 font-code text-[11.5px] text-[var(--ink-muted)] tabular-nums">
                              {row.submittedAt ? (
                                <div>
                                  <span className="text-[var(--ink)]">{formatDateTime(row.submittedAt)}</span>
                                  <div className="font-sans text-[11px] text-[var(--ink-subtle)]">
                                    Sub: {row.submittedByName}
                                  </div>
                                </div>
                              ) : (
                                '—'
                              )}
                              {row.acknowledgedAt ? (
                                <div className="mt-1.5">
                                  <span className="text-[var(--success)]">{formatDateTime(row.acknowledgedAt)}</span>
                                  <div className="font-sans text-[11px] text-[var(--ink-subtle)]">
                                    Ack: {row.acknowledgedByName}
                                  </div>
                                </div>
                              ) : null}
                            </td>
                            <td className="max-w-[200px] px-5 py-3.5 text-[12.5px] text-[var(--ink-muted)]">
                              {row.note || '—'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </>
            )}
          </div>
        ) : groups.length === 0 ? (
          <EmptyState
            icon={<Users className="h-5 w-5" aria-hidden="true" />}
            title="No groups formed yet"
            description="Enrolled students can form teams inside this course."
          />
        ) : (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {groups.map((g) => (
              <div
                key={g.id}
                className="rounded-[var(--radius-xl)] border border-[var(--border)] bg-[var(--surface)] p-5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="font-display text-[17.5px] font-semibold text-[var(--ink)]">{g.name}</h3>
                    <span className="font-code text-[12px] text-[var(--amber-text)]">{g.code}</span>
                  </div>
                  <Badge tone="confirmed">{g.activeMemberCount} active</Badge>
                </div>
                <p className="mt-2 inline-flex items-center gap-1.5 text-[12.5px] text-[var(--ink-muted)]">
                  <Crown className="h-3.5 w-3.5 text-[var(--amber-text)]" aria-hidden="true" />
                  Leader: <strong className="text-[var(--ink)]">{g.leaderName}</strong>
                </p>
                <ul className="mt-3 space-y-1.5 border-t border-[var(--border)] pt-3 text-[13px]">
                  {g.members.map((m) => (
                    <li key={m.id} className="flex items-center justify-between gap-2">
                      <span className="truncate text-[var(--ink)]">{m.fullName}</span>
                      <span className="shrink-0 text-[11.5px] text-[var(--ink-muted)]">
                        {m.status === 'invited' ? 'Invited' : m.memberRole === 'leader' ? 'Leader' : 'Active'}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Create / Edit Assignment sheet/dialog */}
      <Dialog open={sheetOpen} onOpenChange={setSheetOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>{editing ? 'Edit assignment' : `New assignment · ${course?.code}`}</DialogTitle>
            <DialogDescription>
              Choose Individual or Group submission mode. Group assignments require leader acknowledgement.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveAssignment} className="mt-5 space-y-4">
            <Field label="Title" htmlFor="p-asgn-title">
              <Input
                id="p-asgn-title"
                required
                minLength={3}
                maxLength={180}
                placeholder="e.g. Raft Partition Recovery Report"
                value={form.title}
                onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
              />
            </Field>
            <Field label="Description" htmlFor="p-asgn-desc">
              <Textarea
                id="p-asgn-desc"
                required
                minLength={10}
                maxLength={4000}
                placeholder="Describe deliverables and OneDrive naming rules."
                value={form.description}
                onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
              />
            </Field>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field
                label="Submission type"
                hint={
                  editing?.hasSubmissions
                    ? 'Locked because submissions already exist.'
                    : 'Group: leader acknowledges once for all members.'
                }
              >
                <div className="grid grid-cols-2 gap-1 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--canvas)] p-1">
                  {(['individual', 'group'] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      disabled={Boolean(editing?.hasSubmissions)}
                      onClick={() => setForm((p) => ({ ...p, submissionType: t }))}
                      className={`min-h-[34px] cursor-pointer rounded-[var(--radius-sm)] text-[13px] font-medium capitalize disabled:cursor-not-allowed disabled:opacity-60 ${
                        form.submissionType === t
                          ? 'bg-[var(--spruce-900)] text-[var(--ink-on-dark)]'
                          : 'text-[var(--ink-muted)]'
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </Field>
              <Field label="Due date & time" htmlFor="p-asgn-due">
                <Input
                  id="p-asgn-due"
                  type="datetime-local"
                  required
                  value={form.dueDateLocal}
                  onChange={(e) => setForm((p) => ({ ...p, dueDateLocal: e.target.value }))}
                />
              </Field>
            </div>

            <Field label="OneDrive submission link" htmlFor="p-asgn-url">
              <Input
                id="p-asgn-url"
                type="url"
                required
                placeholder="https://onedrive.live.com/?id=..."
                value={form.onedriveUrl}
                onChange={(e) => setForm((p) => ({ ...p, onedriveUrl: e.target.value }))}
              />
            </Field>

            <Field label="Audience">
              <div className="grid grid-cols-2 gap-1 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--canvas)] p-1">
                <button
                  type="button"
                  onClick={() => setForm((p) => ({ ...p, targetScope: 'all' }))}
                  className={`min-h-[34px] cursor-pointer rounded-[var(--radius-sm)] text-[13px] font-medium ${
                    form.targetScope === 'all'
                      ? 'bg-[var(--spruce-900)] text-[var(--ink-on-dark)]'
                      : 'text-[var(--ink-muted)]'
                  }`}
                >
                  All in course
                </button>
                <button
                  type="button"
                  onClick={() => setForm((p) => ({ ...p, targetScope: 'groups' }))}
                  className={`min-h-[34px] cursor-pointer rounded-[var(--radius-sm)] text-[13px] font-medium ${
                    form.targetScope === 'groups'
                      ? 'bg-[var(--spruce-900)] text-[var(--ink-on-dark)]'
                      : 'text-[var(--ink-muted)]'
                  }`}
                >
                  Selected groups
                </button>
              </div>
            </Field>

            {form.targetScope === 'groups' ? (
              <div className="grid gap-2 rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--canvas)] p-3 sm:grid-cols-2">
                {groups.length === 0 ? (
                  <p className="text-[13px] text-[var(--ink-muted)]">No groups exist in this course yet.</p>
                ) : (
                  groups.map((g) => (
                    <label
                      key={g.id}
                      className="flex min-h-[40px] cursor-pointer items-center gap-2 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-3 text-[13px]"
                    >
                      <input
                        type="checkbox"
                        checked={form.targetGroupIds.includes(g.id)}
                        onChange={() =>
                          setForm((prev) => ({
                            ...prev,
                            targetGroupIds: prev.targetGroupIds.includes(g.id)
                              ? prev.targetGroupIds.filter((id) => id !== g.id)
                              : [...prev.targetGroupIds, g.id],
                          }))
                        }
                        className="h-4 w-4 accent-[var(--amber)]"
                      />
                      <span className="truncate font-medium">{g.name}</span>
                    </label>
                  ))
                )}
              </div>
            ) : null}

            {formError ? (
              <p role="alert" className="text-[13px] text-[var(--danger)]">
                {formError}
              </p>
            ) : null}

            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button variant="secondary" onClick={() => setSheetOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" loading={saving}>
                {editing ? 'Save changes' : 'Publish assignment'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Enroll student dialog */}
      <Dialog open={enrollOpen} onOpenChange={setEnrollOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Enroll student in {course?.code}</DialogTitle>
            <DialogDescription>
              Enter a registered student email or student ID.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleEnroll} className="mt-5 space-y-4">
            <Field label="Student email or ID" htmlFor="enroll-id">
              <Input
                id="enroll-id"
                required
                placeholder="e.g. CS2026-010 or student@joineazy.edu"
                value={enrollInput}
                onChange={(e) => setEnrollInput(e.target.value)}
              />
            </Field>
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button variant="secondary" onClick={() => setEnrollOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" loading={enrolling}>
                Enroll
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Confirm assignment delete */}
      <Dialog open={Boolean(deleteAsgn)} onOpenChange={(o) => !o && setDeleteAsgn(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Delete assignment?</DialogTitle>
            <DialogDescription>
              Removes <strong className="text-[var(--ink)]">{deleteAsgn?.title}</strong> and{' '}
              {(deleteAsgn?.stats?.acknowledgedCount ?? 0) + (deleteAsgn?.stats?.submittedCount ?? 0)} linked submission record(s). This cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="secondary" onClick={() => setDeleteAsgn(null)}>
              Cancel
            </Button>
            <Button variant="danger" loading={deleting} onClick={confirmDeleteAssignment}>
              Delete permanently
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Confirm course delete */}
      <Dialog open={deleteCourseOpen} onOpenChange={setDeleteCourseOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Delete {course?.code}?</DialogTitle>
            <DialogDescription>
              Permanently deletes <strong className="text-[var(--ink)]">{course?.title}</strong>, {pluralize(course?.assignmentCount ?? 0, 'assignment')}, {pluralize(course?.groupCount ?? 0, 'group')}, and all linked submissions.
            </DialogDescription>
          </DialogHeader>
          <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="secondary" onClick={() => setDeleteCourseOpen(false)}>
              Cancel
            </Button>
            <Button variant="danger" loading={deleting} onClick={confirmDeleteCourse}>
              Delete course
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
