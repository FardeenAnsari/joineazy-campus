/**
 * Student course detail page (/student/courses/:id).
 * Shows assignments list with deadline horizons and status badges, plus inline
 * course-scoped group creation, invite handling, and roster management.
 */
import * as React from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  BookOpenCheck,
  Check,
  Copy,
  Crown,
  LogOut,
  Mail,
  Plus,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import { toast } from 'sonner';
import { apiRequest, ApiError } from '@/lib/api';
import { fetchCached, getCached, invalidateCache } from '@/lib/queryCache';
import { DarkPanelContours, WorkspaceHeaderContours } from '@/components/backgrounds/CartographyLayers';
import { DeadlineHorizon } from '@/components/campus/DeadlineHorizon';
import { GroupConstellation } from '@/components/campus/GroupConstellation';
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
import { Field, Input, Textarea } from '@/components/ui/input';
import { ProgressBar } from '@/components/ui/progress';
import { CardSkeleton, EmptyState, ErrorState } from '@/components/ui/states';
import { pluralize } from '@/lib/format';
import { navigateWithTransition } from '@/lib/viewTransition';
import { useAuthStore } from '@/store/authStore';
import type { Assignment, CourseDetail, Group, StudentSearchResult } from '@/types';

export function StudentCoursePage({
  onInvitesChanged,
}: {
  onInvitesChanged?: (count: number) => void;
}) {
  const { id: courseId } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);

  const cachedDetail = courseId
    ? getCached<{ course: CourseDetail; assignments: Assignment[] }>(`/courses/${courseId}`)
    : null;
  const cachedGroups = courseId
    ? getCached<{ groups: Group[] }>(`/courses/${courseId}/groups`)
    : null;

  const [course, setCourse] = React.useState<CourseDetail | null>(cachedDetail?.course ?? null);
  const [assignments, setAssignments] = React.useState<Assignment[]>(cachedDetail?.assignments ?? []);
  const [groups, setGroups] = React.useState<Group[]>(cachedGroups?.groups ?? []);
  const [directory, setDirectory] = React.useState<StudentSearchResult[]>([]);
  const [loading, setLoading] = React.useState(!cachedDetail);
  const [error, setError] = React.useState('');

  // Create group dialog
  const [createOpen, setCreateOpen] = React.useState(false);
  const [groupName, setGroupName] = React.useState('');
  const [groupDesc, setGroupDesc] = React.useState('');
  const [creating, setCreating] = React.useState(false);

  // Invite controls
  const [inviteInput, setInviteInput] = React.useState('');
  const [inviteMode, setInviteMode] = React.useState<'invite' | 'instant'>('invite');
  const [inviting, setInviting] = React.useState(false);
  const [copiedCode, setCopiedCode] = React.useState<string | null>(null);

  // Confirm leaving / removing
  const [removeTarget, setRemoveTarget] = React.useState<{
    groupId: string;
    userId: string;
    name: string;
    isSelf: boolean;
  } | null>(null);
  const [removing, setRemoving] = React.useState(false);

  const load = React.useCallback(async (force = false) => {
    if (!courseId) return;
    if (!getCached(`/courses/${courseId}`)) setLoading(true);
    setError('');
    try {
      const [detailRes, groupRes] = await Promise.all([
        fetchCached<{ course: CourseDetail; assignments: Assignment[] }>(`/courses/${courseId}`, { force }),
        fetchCached<{ groups: Group[] }>(`/courses/${courseId}/groups`, { force }),
      ]);
      setCourse(detailRes.course);
      setAssignments(detailRes.assignments);
      setGroups(groupRes.groups);
      if (force) {
        invalidateCache('/courses');
        invalidateCache('/groups');
      }
    } catch (err) {
      if (!getCached(`/courses/${courseId}`)) {
        setError(err instanceof ApiError ? err.message : 'Unable to load course.');
      }
    } finally {
      setLoading(false);
    }
  }, [courseId]);

  React.useEffect(() => {
    load();
  }, [load]);

  // Fetch classmate invite directory lazily only when user actually types a search query.
  React.useEffect(() => {
    if (!courseId || !inviteInput.trim() || directory.length > 0) return;
    fetchCached<{ students: StudentSearchResult[] }>(`/courses/${courseId}/students?q=`)
      .then((res) => setDirectory(res.students))
      .catch(() => {});
  }, [courseId, inviteInput, directory.length]);

  const myActiveGroup = groups.find((g) => g.myStatus === 'active') ?? null;
  const pendingInvites = groups.filter((g) => g.myStatus === 'invited');

  async function handleCreateGroup(e: React.FormEvent) {
    e.preventDefault();
    if (!courseId) return;
    setCreating(true);
    try {
      await apiRequest(`/courses/${courseId}/groups`, {
        method: 'POST',
        bodyJson: { name: groupName.trim(), description: groupDesc.trim() },
      });
      toast.success('Course group created');
      setGroupName('');
      setGroupDesc('');
      setCreateOpen(false);
      await load(true);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not create group.');
    } finally {
      setCreating(false);
    }
  }

  async function handleRespond(groupId: string, decision: 'accept' | 'decline') {
    try {
      await apiRequest(`/groups/${groupId}/respond`, {
        method: 'POST',
        bodyJson: { decision },
      });
      toast.success(decision === 'accept' ? 'Joined group' : 'Invitation declined');
      await load(true);
      onInvitesChanged?.(Math.max(0, pendingInvites.length - 1));
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not respond to invite.');
    }
  }

  async function handleInvite(groupId: string) {
    const identifier = inviteInput.trim();
    if (!identifier) {
      toast.error('Enter an enrolled student email or ID.');
      return;
    }
    setInviting(true);
    try {
      const res = await apiRequest<{ action: string; member: { fullName: string } }>(
        `/groups/${groupId}/members`,
        { method: 'POST', bodyJson: { identifier, mode: inviteMode } }
      );
      toast.success(
        res.action === 'invited'
          ? `Invitation sent to ${res.member.fullName}`
          : `${res.member.fullName} added to the group`
      );
      setInviteInput('');
      await load(true);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not add classmate.');
    } finally {
      setInviting(false);
    }
  }

  async function confirmRemove() {
    if (!removeTarget) return;
    setRemoving(true);
    try {
      const res = await apiRequest<{ groupDeleted?: boolean; newLeaderName?: string }>(
        `/groups/${removeTarget.groupId}/members/${removeTarget.userId}`,
        { method: 'DELETE' }
      );
      if (res.groupDeleted) toast.success('Left and removed empty group');
      else if (res.newLeaderName) toast.success(`Left group · ${res.newLeaderName} is now leader`);
      else toast.success(removeTarget.isSelf ? 'Left group' : 'Member removed');
      setRemoveTarget(null);
      await load(true);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Action failed.');
    } finally {
      setRemoving(false);
    }
  }

  async function copyCode(code: string) {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(code);
      toast.success(`Copied ${code}`);
      window.setTimeout(() => setCopiedCode(null), 1500);
    } catch {
      toast.error('Copy failed.');
    }
  }

  const existingIds = new Set(myActiveGroup?.members.map((m) => m.id) ?? []);
  const q = inviteInput.trim().toLowerCase();
  const suggestions =
    q.length > 0
      ? directory
          .filter(
            (s) =>
              !existingIds.has(s.id) &&
              (s.fullName.toLowerCase().includes(q) ||
                s.email.toLowerCase().includes(q) ||
                s.studentId.toLowerCase().includes(q))
          )
          .slice(0, 4)
      : [];

  return (
    <div className="page-unfold">
      {course ? (
        <TerrainTile
          courseId={course.id}
          progressPct={course.progressPct}
          label={course.code}
          variant="banner"
        />
      ) : null}
      <header className="atlas-grid-paper relative overflow-hidden border-b border-[var(--border)] bg-[var(--canvas)] px-5 pb-6 pt-6 sm:px-9">
        <WorkspaceHeaderContours />
        <div className="relative z-10">
          <Link
            to="/student"
            className="inline-flex min-h-[38px] items-center gap-1.5 text-[13px] font-medium text-[var(--ink-muted)] hover:text-[var(--ink)]"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            All courses
          </Link>

          {course ? (
            <div className="mt-3 flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
              <div className="min-w-0">
                <div
                  className="flex flex-wrap items-center gap-2 font-code text-[12px]"
                  style={{ viewTransitionName: `course-code-${course.id}` } as React.CSSProperties}
                >
                  <span className="font-semibold text-[var(--amber-text)]">{course.code}</span>
                  <span className="text-[var(--ink-muted)]">{course.professorName}</span>
                </div>
                <h1
                  className="mt-1.5 font-display text-[clamp(1.9rem,3.6vw,2.75rem)] font-medium leading-[1.08] text-[var(--ink)]"
                  style={{ viewTransitionName: `course-title-${course.id}` } as React.CSSProperties}
                >
                  {course.title}
                </h1>
                {course.description ? (
                  <p className="mt-2 max-w-2xl text-[14.5px] leading-relaxed text-[var(--ink-muted)]">
                    {course.description}
                  </p>
                ) : null}
              </div>

              <div className="w-full max-w-[260px] shrink-0 rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--ivory)] p-4">
                <div className="flex items-center justify-between text-[12px] tabular-nums">
                  <span className="font-code text-[var(--ink-subtle)]">ELEVATION</span>
                  <span className="font-code font-medium text-[var(--ink)]">{course.progressPct}%</span>
                </div>
                <ProgressBar
                  value={course.progressPct}
                  tone={course.progressPct === 100 ? 'emerald' : 'amber'}
                  label="Course completion"
                  className="mt-2"
                />
              </div>
            </div>
          ) : null}
        </div>
      </header>

      <div className="space-y-8 px-5 pt-7 sm:px-9">
        {loading ? (
          <CardSkeleton rows={3} />
        ) : error || !course ? (
          <ErrorState message={error || 'Course unavailable.'} onRetry={() => load(true)} />
        ) : (
          <>
            {/* Assignments section */}
            <section aria-label="Course assignments" className="space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-[20px] font-semibold tracking-[-0.02em] text-[var(--ink)]">
                  Assignments
                </h2>
                <span className="text-[13px] text-[var(--ink-muted)] tabular-nums">
                  {pluralize(assignments.length, 'assignment')}
                </span>
              </div>

              {assignments.length === 0 ? (
                <EmptyState
                  icon={<BookOpenCheck className="h-5 w-5" aria-hidden="true" />}
                  title="No assignments yet"
                  description="When your professor publishes coursework for this course, it will appear here."
                />
              ) : (
                <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-2">
                  {assignments.map((a) => {
                    const status = a.myStatus ?? 'pending';
                    return (
                      <Link
                        key={a.id}
                        to={`/student/assignments/${a.id}`}
                        onClick={(e) => {
                          if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                          e.preventDefault();
                          navigateWithTransition(navigate, `/student/assignments/${a.id}`);
                        }}
                        className="group flex flex-col rounded-[var(--radius-xl)] border border-[var(--border)] bg-[var(--surface)] p-5 transition-[border-color,background-color] duration-150 hover:border-[var(--amber-border)] hover:bg-[var(--surface-tint)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--amber)]"
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <SubmissionTypeBadge type={a.submissionType} />
                          <SubmissionStatusBadge
                            status={status}
                            isOverdue={a.isOverdue}
                            isLate={a.isLate}
                          />
                        </div>

                        <h3
                          className="mt-3 font-display text-[18px] font-semibold leading-snug tracking-[-0.015em] text-[var(--ink)]"
                          style={{ viewTransitionName: `asgn-title-${a.id}` } as React.CSSProperties}
                        >
                          {a.title}
                        </h3>

                        <p className="mt-1.5 line-clamp-2 text-[13.5px] leading-relaxed text-[var(--ink-muted)]">
                          {a.description}
                        </p>

                        <DeadlineHorizon
                          createdAt={a.createdAt}
                          dueDate={a.dueDate}
                          acknowledged={status === 'acknowledged'}
                          className="mt-4"
                        />

                        <div className="mt-4 flex items-center justify-between gap-2 border-t border-[var(--border)] pt-3 text-[12.5px]">
                          <span className="truncate text-[var(--ink-muted)]">
                            {a.needsGroup
                              ? 'Join or create a group first'
                              : a.waitingForLeaderName
                                ? `Waiting for ${a.waitingForLeaderName} to acknowledge`
                                : status === 'acknowledged' && a.mySubmission?.acknowledgedByName
                                  ? `Acknowledged by ${a.mySubmission.acknowledgedByName}`
                                  : status === 'submitted'
                                    ? 'Ready for acknowledgement'
                                    : 'Upload to OneDrive & submit'}
                          </span>
                          <span className="inline-flex shrink-0 items-center gap-1 font-medium text-[var(--amber-text)]">
                            Open
                            <ArrowRight className="h-3.5 w-3.5 transition-transform duration-150 group-hover:translate-x-0.5" aria-hidden="true" />
                          </span>
                        </div>
                      </Link>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Course-scoped Group section */}
            <section id="group" aria-label="My group in this course" className="space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-[20px] font-semibold tracking-[-0.02em] text-[var(--ink)]">
                    Course group
                  </h2>
                  <p className="text-[13px] text-[var(--ink-muted)]">
                    One active group per student in {course.code}. Only enrolled classmates can join.
                  </p>
                </div>
                {!myActiveGroup ? (
                  <Button variant="primary" onClick={() => setCreateOpen(true)}>
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    Create group
                  </Button>
                ) : null}
              </div>

              {pendingInvites.map((invite) => (
                <div
                  key={invite.id}
                  className="flex flex-col gap-4 rounded-[var(--radius-xl)] border border-[var(--amber-border)] bg-[var(--amber-soft)] p-5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Mail className="h-4 w-4 text-[var(--amber-text)]" aria-hidden="true" />
                      <span className="font-display text-[16.5px] font-semibold text-[var(--ink)]">
                        Invite to {invite.name}
                      </span>
                      <span className="font-code text-[12px] text-[var(--ink-muted)]">{invite.code}</span>
                    </div>
                    <p className="mt-1 text-[13px] text-[var(--ink-muted)]">
                      Led by {invite.leaderName} · {pluralize(invite.activeMemberCount, 'active member')}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <Button variant="secondary" size="sm" onClick={() => handleRespond(invite.id, 'decline')}>
                      Decline
                    </Button>
                    <Button variant="primary" size="sm" onClick={() => handleRespond(invite.id, 'accept')}>
                      <Check className="h-4 w-4" aria-hidden="true" />
                      Accept
                    </Button>
                  </div>
                </div>
              ))}

              {myActiveGroup ? (
                <div className="overflow-hidden rounded-[var(--radius-xl)] border border-[var(--border)] bg-[var(--surface)]">
                  <div className="relative overflow-hidden bg-[var(--spruce-900)] p-5 text-[var(--ink-on-dark)]">
                    <DarkPanelContours />
                    <div className="relative z-10 flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-display text-[20px] font-semibold text-[var(--ink-on-dark)]">
                            {myActiveGroup.name}
                          </h3>
                          <button
                            type="button"
                            onClick={() => copyCode(myActiveGroup.code)}
                            className="press-scale inline-flex min-h-[28px] cursor-pointer items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--spruce-border-strong)] bg-[var(--spruce-850)] px-2 font-code text-[12px] text-[var(--ink-on-dark-muted)]"
                          >
                            {myActiveGroup.code}
                            {copiedCode === myActiveGroup.code ? (
                              <Check className="h-3 w-3 text-[var(--success-dark)]" />
                            ) : (
                              <Copy className="h-3 w-3" />
                            )}
                          </button>
                        </div>
                        {myActiveGroup.description ? (
                          <p className="mt-1 text-[13.5px] text-[var(--ink-on-dark-muted)]">
                            {myActiveGroup.description}
                          </p>
                        ) : null}
                      </div>
                      <Badge tone="confirmedDark">{myActiveGroup.activeMemberCount} active</Badge>
                    </div>
                    <div className="relative z-10 mt-3 flex justify-end">
                      <GroupConstellation memberCount={myActiveGroup.activeMemberCount} />
                    </div>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[540px] border-collapse text-left text-[13.5px]">
                      <thead>
                        <tr className="border-b border-[var(--border)] bg-[var(--canvas)] text-[12.5px] font-medium text-[var(--ink-muted)]">
                          <th className="px-5 py-2.5">Member</th>
                          <th className="px-4 py-2.5">Student ID</th>
                          <th className="px-4 py-2.5">Role</th>
                          <th className="px-4 py-2.5">Status</th>
                          <th className="px-5 py-2.5 text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border)]">
                        {myActiveGroup.members.map((m) => {
                          const isSelf = m.id === user?.id;
                          const canRemove = isSelf || myActiveGroup.myRole === 'leader';
                          return (
                            <tr key={m.id}>
                              <td className="px-5 py-3">
                                <div className="flex items-center gap-2.5">
                                  <Avatar name={m.fullName} seed={m.email} color={m.avatarColor} size="sm" />
                                  <div className="min-w-0">
                                    <div className="truncate font-medium text-[var(--ink)]">{m.fullName}</div>
                                    <div className="truncate text-[12px] text-[var(--ink-muted)]">{m.email}</div>
                                  </div>
                                </div>
                              </td>
                              <td className="whitespace-nowrap px-4 py-3 font-code text-[12px] text-[var(--ink-muted)]">
                                {m.studentId ?? 'N/A'}
                              </td>
                              <td className="whitespace-nowrap px-4 py-3">
                                <Badge tone={m.memberRole === 'leader' ? 'teal' : 'neutral'}>
                                  {m.memberRole === 'leader' ? (
                                    <>
                                      <Crown className="h-3 w-3" aria-hidden="true" />
                                      Leader
                                    </>
                                  ) : (
                                    'Member'
                                  )}
                                </Badge>
                              </td>
                              <td className="whitespace-nowrap px-4 py-3">
                                <Badge tone={m.status === 'active' ? 'confirmed' : 'step1'}>
                                  {m.status === 'active' ? 'Active' : 'Invited'}
                                </Badge>
                              </td>
                              <td className="whitespace-nowrap px-5 py-3 text-right">
                                {canRemove ? (
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    onClick={() =>
                                      setRemoveTarget({
                                        groupId: myActiveGroup.id,
                                        userId: m.id,
                                        name: m.fullName,
                                        isSelf,
                                      })
                                    }
                                  >
                                    {isSelf ? (
                                      <>
                                        <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                                        Leave
                                      </>
                                    ) : (
                                      <>
                                        <Trash2 className="h-3.5 w-3.5 text-[var(--danger)]" aria-hidden="true" />
                                        <span className="text-[var(--danger)]">Remove</span>
                                      </>
                                    )}
                                  </Button>
                                ) : (
                                  <span className="text-[12px] text-[var(--ink-subtle)]">Leader only</span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Invite classmates enrolled in THIS course */}
                  <div className="border-t border-[var(--border)] bg-[var(--canvas)] px-5 py-4">
                    <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
                      <div className="relative min-w-0 flex-1">
                        <Input
                          aria-label={`Invite enrolled student to ${myActiveGroup.name}`}
                          placeholder="Search enrolled classmate by email or student ID..."
                          value={inviteInput}
                          onChange={(e) => setInviteInput(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleInvite(myActiveGroup.id);
                            }
                          }}
                        />
                        {suggestions.length > 0 ? (
                          <ul className="mt-1.5 divide-y divide-[var(--border)] rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)]">
                            {suggestions.map((s) => (
                              <li key={s.id}>
                                <button
                                  type="button"
                                  onClick={() => setInviteInput(s.studentId)}
                                  className="flex min-h-[44px] w-full cursor-pointer items-center justify-between gap-2 px-3 py-2 text-left text-[13px] hover:bg-[var(--surface-hover)]"
                                >
                                  <span className="min-w-0 truncate">
                                    <span className="font-medium text-[var(--ink)]">{s.fullName}</span>{' '}
                                    <span className="text-[var(--ink-muted)]">
                                      {s.groupName ? `(in ${s.groupName})` : '(available)'}
                                    </span>
                                  </span>
                                  <span className="shrink-0 font-code text-[12px] text-[var(--amber-text)]">
                                    {s.studentId}
                                  </span>
                                </button>
                              </li>
                            ))}
                          </ul>
                        ) : null}
                      </div>

                      <div className="flex shrink-0 flex-wrap items-center gap-2">
                        <div className="flex rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] p-0.5">
                          <button
                            type="button"
                            onClick={() => setInviteMode('invite')}
                            className={`min-h-[34px] cursor-pointer rounded-[var(--radius-sm)] px-3 text-[12.5px] font-medium ${
                              inviteMode === 'invite'
                                ? 'bg-[var(--spruce-900)] text-[var(--ink-on-dark)]'
                                : 'text-[var(--ink-muted)]'
                            }`}
                          >
                            Invite
                          </button>
                          <button
                            type="button"
                            onClick={() => setInviteMode('instant')}
                            className={`min-h-[34px] cursor-pointer rounded-[var(--radius-sm)] px-3 text-[12.5px] font-medium ${
                              inviteMode === 'instant'
                                ? 'bg-[var(--spruce-900)] text-[var(--ink-on-dark)]'
                                : 'text-[var(--ink-muted)]'
                            }`}
                          >
                            Add directly
                          </button>
                        </div>

                        <Button
                          variant="amber"
                          loading={inviting}
                          onClick={() => handleInvite(myActiveGroup.id)}
                          className="min-h-[40px]"
                        >
                          <UserPlus className="h-4 w-4" aria-hidden="true" />
                          {inviteMode === 'invite' ? 'Send invite' : 'Add'}
                        </Button>
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <EmptyState
                  icon={<Users className="h-5 w-5" aria-hidden="true" />}
                  title={`No group in ${course.code} yet`}
                  description="Create a team to collaborate on group assignments, or accept an invite sent by a classmate in this course."
                  action={
                    <Button variant="primary" onClick={() => setCreateOpen(true)}>
                      <Plus className="h-4 w-4" aria-hidden="true" />
                      Create {course.code} group
                    </Button>
                  }
                />
              )}
            </section>
          </>
        )}
      </div>

      {/* Create group dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create group for {course?.code}</DialogTitle>
            <DialogDescription>
              You become the group leader and can invite classmates enrolled in this course.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateGroup} className="mt-5 space-y-4">
            <Field label="Group name" htmlFor="cg-name">
              <Input
                id="cg-name"
                required
                minLength={2}
                maxLength={120}
                placeholder="e.g. Horizon Squad"
                value={groupName}
                onChange={(e) => setGroupName(e.target.value)}
              />
            </Field>
            <Field label="Description (optional)" htmlFor="cg-desc">
              <Textarea
                id="cg-desc"
                maxLength={500}
                placeholder="Brief team focus or roles."
                value={groupDesc}
                onChange={(e) => setGroupDesc(e.target.value)}
              />
            </Field>
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button variant="secondary" onClick={() => setCreateOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" loading={creating}>
                Create group
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Confirm leave/remove dialog */}
      <Dialog open={Boolean(removeTarget)} onOpenChange={(o) => !o && setRemoveTarget(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>
              {removeTarget?.isSelf ? 'Leave this group?' : `Remove ${removeTarget?.name}?`}
            </DialogTitle>
            <DialogDescription>
              {removeTarget?.isSelf
                ? 'If you are the leader, leadership transfers to the earliest-joined active member. If you are the only member and submissions exist, leaving is blocked.'
                : 'They will lose access to this group’s shared submissions for this course.'}
            </DialogDescription>
          </DialogHeader>
          <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="secondary" onClick={() => setRemoveTarget(null)}>
              Cancel
            </Button>
            <Button variant="danger" loading={removing} onClick={confirmRemove}>
              {removeTarget?.isSelf ? 'Leave group' : 'Remove member'}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
