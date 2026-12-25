/**
 * Course-scoped groups overview page (/student/groups).
 * Shows memberships and pending invitations grouped across all enrolled courses,
 * enforces one active group per course, and scopes classmate search to each group's course.
 */
import * as React from 'react';
import { Link } from 'react-router-dom';
import { Check, Copy, Crown, LogOut, Mail, Plus, Trash2, UserPlus, Users } from 'lucide-react';
import { toast } from 'sonner';
import { apiRequest, ApiError } from '@/lib/api';
import { fetchCached, getCached, invalidateCache } from '@/lib/queryCache';
import { DarkPanelContours, WorkspaceHeaderContours } from '@/components/backgrounds/CartographyLayers';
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
import { CardSkeleton, EmptyState, ErrorState } from '@/components/ui/states';
import { pluralize } from '@/lib/format';
import { useAuthStore } from '@/store/authStore';
import type { Group, StudentCourseCard, StudentSearchResult } from '@/types';

export function GroupsPage({ onInvitesChanged }: { onInvitesChanged?: (count: number) => void }) {
  const user = useAuthStore((s) => s.user);
  const cachedGroups = getCached<{ groups: Group[] }>('/groups');
  const cachedCourses = getCached<{ courses: StudentCourseCard[] }>('/courses');
  const [groups, setGroups] = React.useState<Group[]>(cachedGroups?.groups ?? []);
  const [courses, setCourses] = React.useState<StudentCourseCard[]>(cachedCourses?.courses ?? []);
  const [dirByCourse, setDirByCourse] = React.useState<Record<string, StudentSearchResult[]>>({});
  const [loading, setLoading] = React.useState(!(cachedGroups && cachedCourses));
  const [error, setError] = React.useState('');

  const [createOpen, setCreateOpen] = React.useState(false);
  const [selectedCourseId, setSelectedCourseId] = React.useState('');
  const [newName, setNewName] = React.useState('');
  const [newDesc, setNewDesc] = React.useState('');
  const [creating, setCreating] = React.useState(false);

  const [inviteInputs, setInviteInputs] = React.useState<Record<string, string>>({});
  const [inviteModes, setInviteModes] = React.useState<Record<string, 'invite' | 'instant'>>({});
  const [inviteBusy, setInviteBusy] = React.useState<Record<string, boolean>>({});
  const [copiedCode, setCopiedCode] = React.useState<string | null>(null);
  const [removeTarget, setRemoveTarget] = React.useState<{
    groupId: string;
    userId: string;
    name: string;
    isSelf: boolean;
  } | null>(null);
  const [removing, setRemoving] = React.useState(false);

  const load = React.useCallback(async (force = false) => {
    if (!(getCached('/groups') && getCached('/courses'))) setLoading(true);
    setError('');
    try {
      const [gRes, cRes] = await Promise.all([
        fetchCached<{ groups: Group[] }>('/groups', { force }),
        fetchCached<{ courses: StudentCourseCard[] }>('/courses', { force }),
      ]);
      setGroups(gRes.groups);
      setCourses(cRes.courses);
      onInvitesChanged?.(gRes.groups.filter((g) => g.myStatus === 'invited').length);

      const available = cRes.courses.filter((c) => !c.myGroup);
      setSelectedCourseId((prev) => prev || available[0]?.id || cRes.courses[0]?.id || '');
    } catch (err) {
      if (!getCached('/groups')) {
        setError(err instanceof ApiError ? err.message : 'Unable to load groups.');
      }
    } finally {
      setLoading(false);
    }
  }, [onInvitesChanged]);

  // Lazily fetch classmate directory only when the student types inside a group's invite field.
  const ensureDirectory = React.useCallback(
    (courseId: string) => {
      if (dirByCourse[courseId]) return;
      fetchCached<{ students: StudentSearchResult[] }>(`/courses/${courseId}/students?q=`)
        .then((res) => setDirByCourse((prev) => ({ ...prev, [courseId]: res.students })))
        .catch(() => {});
    },
    [dirByCourse]
  );

  React.useEffect(() => {
    for (const [groupId, value] of Object.entries(inviteInputs)) {
      if (!value.trim()) continue;
      const group = groups.find((g) => g.id === groupId);
      if (group) ensureDirectory(group.courseId);
    }
  }, [inviteInputs, groups, ensureDirectory]);

  React.useEffect(() => {
    load();
  }, [load]);

  const ungroupedCourses = courses.filter((c) => !c.myGroup);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedCourseId) return;
    setCreating(true);
    try {
      await apiRequest(`/courses/${selectedCourseId}/groups`, {
        method: 'POST',
        bodyJson: { name: newName.trim(), description: newDesc.trim() },
      });
      toast.success('Course group created');
      setNewName('');
      setNewDesc('');
      setCreateOpen(false);
      invalidateCache('/courses');
      invalidateCache('/groups');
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
      invalidateCache('/courses');
      invalidateCache('/groups');
      await load(true);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not update invitation.');
    }
  }

  async function handleInvite(groupId: string) {
    const identifier = (inviteInputs[groupId] ?? '').trim();
    if (!identifier) {
      toast.error('Enter an enrolled student email or ID.');
      return;
    }
    const mode = inviteModes[groupId] ?? 'invite';
    setInviteBusy((prev) => ({ ...prev, [groupId]: true }));
    try {
      const res = await apiRequest<{ action: string; member: { fullName: string } }>(
        `/groups/${groupId}/members`,
        { method: 'POST', bodyJson: { identifier, mode } }
      );
      toast.success(
        res.action === 'invited'
          ? `Invitation sent to ${res.member.fullName}`
          : `${res.member.fullName} added to the group`
      );
      setInviteInputs((prev) => ({ ...prev, [groupId]: '' }));
      invalidateCache('/groups');
      await load(true);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not add classmate.');
    } finally {
      setInviteBusy((prev) => ({ ...prev, [groupId]: false }));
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
      invalidateCache('/courses');
      invalidateCache('/groups');
      await load(true);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not remove member.');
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

  const pendingInvites = groups.filter((g) => g.myStatus === 'invited');
  const activeGroups = groups.filter((g) => g.myStatus === 'active');

  return (
    <div className="page-unfold">
      <header className="atlas-grid-paper relative overflow-hidden border-b border-[var(--border)] bg-[var(--canvas)] px-5 pb-7 pt-8 sm:px-9 sm:pt-10">
        <WorkspaceHeaderContours />
        <div className="relative z-10 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <div className="font-code text-[11.5px] tracking-[0.06em] text-[var(--ink-subtle)]">
              CONNECTED NETWORKS
            </div>
            <h1 className="mt-2 font-display text-[clamp(2rem,3.6vw,2.75rem)] font-medium leading-[1.08] text-[var(--ink)]">
              Course groups.
            </h1>
            <p className="mt-2 max-w-xl text-[15px] text-[var(--ink-muted)]">
              Groups stay scoped to one course. You may join one active group per course.
            </p>
          </div>
          {ungroupedCourses.length > 0 ? (
            <Button variant="primary" onClick={() => setCreateOpen(true)}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              New course group
            </Button>
          ) : null}
        </div>
      </header>

      <div className="space-y-6 px-5 pt-7 sm:px-9">
        {loading ? (
          <CardSkeleton rows={2} />
        ) : error ? (
          <ErrorState message={error} onRetry={load} />
        ) : (
          <>
            {pendingInvites.length > 0 ? (
              <section aria-label="Pending invitations" className="space-y-3">
                <h2 className="font-display text-[20px] font-semibold text-[var(--ink)]">
                  Pending invitations
                </h2>
                {pendingInvites.map((invite) => (
                  <div
                    key={invite.id}
                    className="flex flex-col gap-4 rounded-[var(--radius-xl)] border border-[var(--amber-border)] bg-[var(--amber-soft)] p-5 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <Mail className="h-4 w-4 text-[var(--amber-text)]" aria-hidden="true" />
                        <span className="font-code text-[12px] font-semibold text-[var(--amber-text)]">
                          {invite.courseCode}
                        </span>
                        <span className="font-display text-[17px] font-semibold text-[var(--ink)]">
                          {invite.name}
                        </span>
                      </div>
                      <p className="mt-1 text-[13px] text-[var(--ink-muted)]">
                        {invite.courseTitle} · Led by {invite.leaderName} ·{' '}
                        {pluralize(invite.activeMemberCount, 'active member')}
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
              </section>
            ) : null}

            {activeGroups.length === 0 ? (
              <EmptyState
                icon={<Users className="h-5 w-5" aria-hidden="true" />}
                title="No active groups yet"
                description="Create a group inside one of your enrolled courses or accept an invite from a classmate."
                action={
                  ungroupedCourses.length > 0 ? (
                    <Button variant="primary" onClick={() => setCreateOpen(true)}>
                      <Plus className="h-4 w-4" aria-hidden="true" />
                      Create group
                    </Button>
                  ) : null
                }
              />
            ) : (
              <div className="space-y-6">
                {activeGroups.map((group) => {
                  const isLeader = group.myRole === 'leader';
                  const dir = dirByCourse[group.courseId] ?? [];
                  const existingIds = new Set(group.members.map((m) => m.id));
                  const q = (inviteInputs[group.id] ?? '').trim().toLowerCase();
                  const suggestions =
                    q.length > 0
                      ? dir
                          .filter(
                            (s) =>
                              !existingIds.has(s.id) &&
                              (s.fullName.toLowerCase().includes(q) ||
                                s.email.toLowerCase().includes(q) ||
                                s.studentId.toLowerCase().includes(q))
                          )
                          .slice(0, 4)
                      : [];
                  const mode = inviteModes[group.id] ?? 'invite';

                  return (
                    <section
                      key={group.id}
                      className="overflow-hidden rounded-[var(--radius-xl)] border border-[var(--border)] bg-[var(--surface)]"
                    >
                      <div className="relative overflow-hidden bg-[var(--spruce-900)] p-5 text-[var(--ink-on-dark)]">
                        <DarkPanelContours />
                        <div className="relative z-10 flex flex-wrap items-start justify-between gap-3">
                          <div className="min-w-0">
                            <Link
                              to={`/student/courses/${group.courseId}`}
                              className="font-code text-[12px] font-semibold text-[var(--amber)] hover:underline"
                            >
                              {group.courseCode} · {group.courseTitle}
                            </Link>
                            <div className="mt-1 flex flex-wrap items-center gap-2">
                              <h2 className="font-display text-[21px] font-semibold text-[var(--ink-on-dark)]">
                                {group.name}
                              </h2>
                              <button
                                type="button"
                                onClick={() => copyCode(group.code)}
                                className="press-scale inline-flex min-h-[28px] cursor-pointer items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--spruce-border-strong)] bg-[var(--spruce-850)] px-2 font-code text-[12px] text-[var(--ink-on-dark-muted)]"
                              >
                                {group.code}
                                {copiedCode === group.code ? (
                                  <Check className="h-3 w-3 text-[var(--success-dark)]" />
                                ) : (
                                  <Copy className="h-3 w-3" />
                                )}
                              </button>
                            </div>
                          </div>
                          <Badge tone="confirmedDark">{group.activeMemberCount} active</Badge>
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
                            {group.members.map((m) => {
                              const isSelf = m.id === user?.id;
                              const canRemove = isSelf || isLeader;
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
                                            groupId: group.id,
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

                      <div className="border-t border-[var(--border)] bg-[var(--canvas)] px-5 py-4">
                        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
                          <div className="relative min-w-0 flex-1">
                            <Input
                              aria-label={`Invite classmate enrolled in ${group.courseCode}`}
                              placeholder={`Invite ${group.courseCode} classmate by email or ID...`}
                              value={inviteInputs[group.id] ?? ''}
                              onChange={(e) =>
                                setInviteInputs((p) => ({ ...p, [group.id]: e.target.value }))
                              }
                            />
                            {suggestions.length > 0 ? (
                              <ul className="mt-1.5 divide-y divide-[var(--border)] rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)]">
                                {suggestions.map((s) => (
                                  <li key={s.id}>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setInviteInputs((p) => ({ ...p, [group.id]: s.studentId }))
                                      }
                                      className="flex min-h-[44px] w-full cursor-pointer items-center justify-between gap-2 px-3 py-2 text-left text-[13px] hover:bg-[var(--surface-hover)]"
                                    >
                                      <span className="truncate">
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
                                onClick={() => setInviteModes((p) => ({ ...p, [group.id]: 'invite' }))}
                                className={`min-h-[34px] cursor-pointer rounded-[var(--radius-sm)] px-3 text-[12.5px] font-medium ${
                                  mode === 'invite'
                                    ? 'bg-[var(--spruce-900)] text-[var(--ink-on-dark)]'
                                    : 'text-[var(--ink-muted)]'
                                }`}
                              >
                                Invite
                              </button>
                              <button
                                type="button"
                                onClick={() => setInviteModes((p) => ({ ...p, [group.id]: 'instant' }))}
                                className={`min-h-[34px] cursor-pointer rounded-[var(--radius-sm)] px-3 text-[12.5px] font-medium ${
                                  mode === 'instant'
                                    ? 'bg-[var(--spruce-900)] text-[var(--ink-on-dark)]'
                                    : 'text-[var(--ink-muted)]'
                                }`}
                              >
                                Add directly
                              </button>
                            </div>
                            <Button
                              variant="amber"
                              loading={Boolean(inviteBusy[group.id])}
                              onClick={() => handleInvite(group.id)}
                              className="min-h-[40px]"
                            >
                              <UserPlus className="h-4 w-4" aria-hidden="true" />
                              {mode === 'invite' ? 'Send invite' : 'Add'}
                            </Button>
                          </div>
                        </div>
                      </div>
                    </section>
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
            <DialogTitle>Create course group</DialogTitle>
            <DialogDescription>
              Pick a course where you are not yet in an active group.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreate} className="mt-5 space-y-4">
            <Field label="Course" htmlFor="grp-course">
              <Select
                id="grp-course"
                value={selectedCourseId}
                onChange={(e) => setSelectedCourseId(e.target.value)}
                className="h-10"
              >
                {ungroupedCourses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.code} — {c.title}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Group name" htmlFor="grp-name">
              <Input
                id="grp-name"
                required
                minLength={2}
                maxLength={120}
                placeholder="e.g. Horizon Squad"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
              />
            </Field>
            <Field label="Description (optional)" htmlFor="grp-desc">
              <Textarea
                id="grp-desc"
                maxLength={500}
                placeholder="Brief team focus or roles."
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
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

      <Dialog open={Boolean(removeTarget)} onOpenChange={(o) => !o && setRemoveTarget(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>
              {removeTarget?.isSelf ? 'Leave this group?' : `Remove ${removeTarget?.name}?`}
            </DialogTitle>
            <DialogDescription>
              {removeTarget?.isSelf
                ? 'Leadership transfers automatically to the earliest-joined active member. Solo leaders with submissions cannot leave.'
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
