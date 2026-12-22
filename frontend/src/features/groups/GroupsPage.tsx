/**
 * Student group management workspace.
 * Supports creating groups, viewing/accepting/declining pending invitations,
 * searching peers, inviting by email or student ID (pending invite or instant add),
 * and leader-controlled member removal.
 */
import * as React from 'react';
import {
  Check,
  Copy,
  LogOut,
  Mail,
  Plus,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import { toast } from 'sonner';
import { apiRequest, ApiError } from '@/lib/api';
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
import { Field, Input, Textarea } from '@/components/ui/input';
import { CardSkeleton, EmptyState, ErrorState } from '@/components/ui/states';
import { pluralize } from '@/lib/format';
import { useAuthStore } from '@/store/authStore';
import type { Group, StudentSearchResult } from '@/types';

export function GroupsPage({ onInvitesChanged }: { onInvitesChanged?: (count: number) => void }) {
  const user = useAuthStore((s) => s.user);
  const [groups, setGroups] = React.useState<Group[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState('');

  // Create group dialog state
  const [createOpen, setCreateOpen] = React.useState(false);
  const [newName, setNewName] = React.useState('');
  const [newDesc, setNewDesc] = React.useState('');
  const [creating, setCreating] = React.useState(false);

  // Per-group invite inputs
  const [inviteInputs, setInviteInputs] = React.useState<Record<string, string>>({});
  const [inviteModes, setInviteModes] = React.useState<Record<string, 'invite' | 'instant'>>({});
  const [inviteBusy, setInviteBusy] = React.useState<Record<string, boolean>>({});
  const [directory, setDirectory] = React.useState<StudentSearchResult[]>([]);
  const [copiedCode, setCopiedCode] = React.useState<string | null>(null);

  const loadGroups = React.useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [gRes, sRes] = await Promise.all([
        apiRequest<{ groups: Group[] }>('/groups'),
        apiRequest<{ students: StudentSearchResult[] }>('/students/search?q='),
      ]);
      setGroups(gRes.groups);
      setDirectory(sRes.students);
      onInvitesChanged?.(gRes.groups.filter((g) => g.myStatus === 'invited').length);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load groups.');
    } finally {
      setLoading(false);
    }
  }, [onInvitesChanged]);

  React.useEffect(() => {
    loadGroups();
  }, [loadGroups]);

  async function handleCreateGroup(e: React.FormEvent) {
    e.preventDefault();
    setCreating(true);
    try {
      await apiRequest('/groups', {
        method: 'POST',
        bodyJson: { name: newName.trim(), description: newDesc.trim() },
      });
      toast.success('Group created');
      setNewName('');
      setNewDesc('');
      setCreateOpen(false);
      await loadGroups();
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
      await loadGroups();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not update invitation.');
    }
  }

  async function handleInvite(groupId: string) {
    const identifier = (inviteInputs[groupId] ?? '').trim();
    if (!identifier) {
      toast.error('Enter a student email or student ID.');
      return;
    }
    const mode = inviteModes[groupId] ?? 'invite';
    setInviteBusy((prev) => ({ ...prev, [groupId]: true }));
    try {
      const res = await apiRequest<{ action: string; member: { fullName: string } }>(
        `/groups/${groupId}/members`,
        {
          method: 'POST',
          bodyJson: { identifier, mode },
        }
      );
      toast.success(
        res.action === 'invited'
          ? `Invitation sent to ${res.member.fullName}`
          : `${res.member.fullName} added to the group`
      );
      setInviteInputs((prev) => ({ ...prev, [groupId]: '' }));
      await loadGroups();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not add member.');
    } finally {
      setInviteBusy((prev) => ({ ...prev, [groupId]: false }));
    }
  }

  async function handleRemoveMember(groupId: string, userId: string, isSelf: boolean) {
    try {
      await apiRequest(`/groups/${groupId}/members/${userId}`, { method: 'DELETE' });
      toast.success(isSelf ? 'Left group' : 'Member removed');
      await loadGroups();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not remove member.');
    }
  }

  async function copyCode(code: string) {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(code);
      toast.success(`Copied ${code}`);
      window.setTimeout(() => setCopiedCode(null), 1600);
    } catch {
      toast.error('Copy failed.');
    }
  }

  const pendingInvites = groups.filter((g) => g.myStatus === 'invited');
  const activeGroups = groups.filter((g) => g.myStatus === 'active');

  return (
    <div className="space-y-6">
      <header className="relative overflow-hidden border-b border-[var(--border)] bg-[var(--canvas)] px-5 pb-6 pt-7 sm:px-8">
        <WorkspaceHeaderContours />
        <div className="relative z-10 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="font-display text-[30px] font-semibold leading-[1.15] tracking-[-0.025em] text-[var(--ink)] sm:text-[34px]">
              Groups
            </h1>
            <p className="mt-1.5 max-w-xl text-[14.5px] text-[var(--ink-muted)]">
              Form your project studio and invite teammates using their campus email or student ID.
            </p>
          </div>
          <Button variant="primary" onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            New group
          </Button>
        </div>
      </header>

      <div className="space-y-6 px-5 sm:px-8">
        {loading ? (
          <CardSkeleton rows={2} />
        ) : error ? (
          <ErrorState message={error} onRetry={loadGroups} />
        ) : (
          <>
            {/* Pending invitations band */}
            {pendingInvites.length > 0 ? (
              <section aria-label="Pending group invitations" className="space-y-3">
                <h2 className="font-display text-[20px] font-semibold tracking-[-0.02em] text-[var(--ink)]">
                  Pending invitations
                </h2>
                {pendingInvites.map((invite) => (
                  <div
                    key={invite.id}
                    className="flex flex-col gap-4 rounded-[var(--radius-xl)] border border-[var(--amber-border)] bg-[var(--amber-soft)] p-5 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <Mail className="h-4 w-4 shrink-0 text-[var(--amber-text)]" aria-hidden="true" />
                        <span className="font-display text-[17px] font-semibold text-[var(--ink)]">
                          {invite.name}
                        </span>
                        <span className="font-code text-[12px] text-[var(--ink-muted)]">{invite.code}</span>
                      </div>
                      {invite.description ? (
                        <p className="mt-1 text-[13.5px] text-[var(--ink-muted)]">{invite.description}</p>
                      ) : null}
                      <p className="mt-1 text-[12.5px] text-[var(--ink-muted)]">
                        {pluralize(invite.activeMemberCount, 'active member')}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <Button variant="secondary" size="sm" onClick={() => handleRespond(invite.id, 'decline')}>
                        Decline
                      </Button>
                      <Button variant="primary" size="sm" onClick={() => handleRespond(invite.id, 'accept')}>
                        <Check className="h-4 w-4" aria-hidden="true" />
                        Accept invite
                      </Button>
                    </div>
                  </div>
                ))}
              </section>
            ) : null}

            {/* Active groups */}
            {activeGroups.length === 0 ? (
              <EmptyState
                icon={<Users className="h-5 w-5" aria-hidden="true" />}
                title="You are not in a group yet"
                description="Create a new project group to invite teammates by email or student ID, or accept an invitation sent by a classmate."
                action={
                  <Button variant="primary" onClick={() => setCreateOpen(true)}>
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    Create your first group
                  </Button>
                }
              />
            ) : (
              <div className="space-y-6">
                {activeGroups.map((group) => {
                  const isLeader = group.myRole === 'leader';
                  const existingMemberIds = new Set(group.members.map((m) => m.id));
                  const query = (inviteInputs[group.id] ?? '').trim().toLowerCase();
                  const suggestions = query.length > 0
                    ? directory.filter(
                        (s) =>
                          !existingMemberIds.has(s.id) &&
                          (s.fullName.toLowerCase().includes(query) ||
                            s.email.toLowerCase().includes(query) ||
                            s.studentId.toLowerCase().includes(query))
                      ).slice(0, 4)
                    : [];
                  const mode = inviteModes[group.id] ?? 'invite';

                  return (
                    <section
                      key={group.id}
                      className="overflow-hidden rounded-[var(--radius-xl)] border border-[var(--border)] bg-[var(--surface)]"
                    >
                      {/* Selective Dark Spruce feature header per group */}
                      <div className="relative overflow-hidden bg-[var(--spruce-900)] p-5 text-[var(--ink-on-dark)] sm:p-6">
                        <DarkPanelContours />
                        <div className="relative z-10 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2.5">
                              <h2 className="font-display text-[22px] font-semibold tracking-[-0.02em] text-[var(--ink-on-dark)]">
                                {group.name}
                              </h2>
                              <button
                                type="button"
                                onClick={() => copyCode(group.code)}
                                title="Copy group code"
                                className="press-scale inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-[var(--spruce-border-strong)] bg-[var(--spruce-850)] px-2 py-0.5 font-code text-[12px] text-[var(--ink-on-dark-muted)] hover:text-[var(--ink-on-dark)] cursor-pointer"
                              >
                                {group.code}
                                {copiedCode === group.code ? (
                                  <Check className="h-3 w-3 text-[var(--success-dark)]" />
                                ) : (
                                  <Copy className="h-3 w-3" />
                                )}
                              </button>
                            </div>
                            {group.description ? (
                              <p className="mt-1.5 max-w-2xl text-[14px] text-[var(--ink-on-dark-muted)]">
                                {group.description}
                              </p>
                            ) : null}
                          </div>

                          <div className="flex shrink-0 items-center gap-2">
                            <Badge tone="confirmedDark">{group.activeMemberCount} active</Badge>
                            {group.invitedMemberCount > 0 ? (
                              <Badge tone="amberDark">{group.invitedMemberCount} invited</Badge>
                            ) : null}
                          </div>
                        </div>
                      </div>

                      {/* Member roster (clean white surface, no background noise behind table) */}
                      <div className="overflow-x-auto">
                        <table className="w-full border-collapse text-left text-[13.5px]">
                          <thead>
                            <tr className="border-b border-[var(--border)] bg-[var(--canvas)] text-[12.5px] font-medium text-[var(--ink-muted)]">
                              <th className="px-5 py-2.5">Member</th>
                              <th className="px-5 py-2.5">Student ID</th>
                              <th className="px-5 py-2.5">Role</th>
                              <th className="px-5 py-2.5">Status</th>
                              <th className="px-5 py-2.5 text-right">Action</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[var(--border)]">
                            {group.members.map((member) => {
                              const isSelf = member.id === user?.id;
                              const canRemove = isSelf || isLeader;
                              return (
                                <tr key={member.id} className="hover:bg-[var(--surface-hover)]">
                                  <td className="px-5 py-3">
                                    <div className="flex min-w-0 items-center gap-3">
                                      <Avatar name={member.fullName} color={member.avatarColor} size="sm" />
                                      <div className="min-w-0">
                                        <div className="font-medium text-[var(--ink)]">{member.fullName}</div>
                                        <div className="break-all text-[12.5px] text-[var(--ink-muted)]">
                                          {member.email}
                                        </div>
                                      </div>
                                    </div>
                                  </td>
                                  <td className="whitespace-nowrap px-5 py-3 font-code text-[12.5px] text-[var(--ink-muted)]">
                                    {member.studentId ?? 'N/A'}
                                  </td>
                                  <td className="whitespace-nowrap px-5 py-3">
                                    <Badge tone={member.memberRole === 'leader' ? 'teal' : 'neutral'}>
                                      {member.memberRole === 'leader' ? 'Leader' : 'Member'}
                                    </Badge>
                                  </td>
                                  <td className="whitespace-nowrap px-5 py-3">
                                    <Badge tone={member.status === 'active' ? 'confirmed' : 'step1'}>
                                      {member.status === 'active' ? 'Active' : 'Invited'}
                                    </Badge>
                                  </td>
                                  <td className="whitespace-nowrap px-5 py-3 text-right">
                                    {canRemove ? (
                                      <Button
                                        variant="ghost"
                                        size="sm"
                                        onClick={() => handleRemoveMember(group.id, member.id, isSelf)}
                                        aria-label={isSelf ? 'Leave group' : `Remove ${member.fullName}`}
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
                                      <span className="text-[12.5px] text-[var(--ink-subtle)]">Leader only</span>
                                    )}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>

                      {/* Invite / add member controls */}
                      <div className="border-t border-[var(--border)] bg-[var(--canvas)] px-5 py-4">
                        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
                          <div className="relative min-w-0 flex-1">
                            <Input
                              aria-label={`Invite student to ${group.name}`}
                              placeholder="Enter student email or ID (e.g. CS2026-006)"
                              value={inviteInputs[group.id] ?? ''}
                              onChange={(e) =>
                                setInviteInputs((prev) => ({ ...prev, [group.id]: e.target.value }))
                              }
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  handleInvite(group.id);
                                }
                              }}
                              className="h-9"
                            />
                            {suggestions.length > 0 ? (
                              <ul
                                role="listbox"
                                className="mt-1.5 divide-y divide-[var(--border)] rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)]"
                              >
                                {suggestions.map((s) => (
                                  <li key={s.id}>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setInviteInputs((prev) => ({ ...prev, [group.id]: s.studentId }))
                                      }
                                      className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-[13px] hover:bg-[var(--surface-hover)] cursor-pointer"
                                    >
                                      <span className="min-w-0 truncate font-medium text-[var(--ink)]">
                                        {s.fullName}{' '}
                                        <span className="font-normal text-[var(--ink-muted)]">({s.email})</span>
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
                            <div
                              role="group"
                              aria-label="Member add mode"
                              className="flex rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] p-0.5"
                            >
                              <button
                                type="button"
                                onClick={() => setInviteModes((p) => ({ ...p, [group.id]: 'invite' }))}
                                className={`rounded-[var(--radius-sm)] px-2.5 py-1 text-[12.5px] font-medium cursor-pointer ${
                                  mode === 'invite'
                                    ? 'bg-[var(--spruce-900)] text-[var(--ink-on-dark)]'
                                    : 'text-[var(--ink-muted)]'
                                }`}
                              >
                                Send invite
                              </button>
                              <button
                                type="button"
                                onClick={() => setInviteModes((p) => ({ ...p, [group.id]: 'instant' }))}
                                className={`rounded-[var(--radius-sm)] px-2.5 py-1 text-[12.5px] font-medium cursor-pointer ${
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
                              size="sm"
                              loading={Boolean(inviteBusy[group.id])}
                              onClick={() => handleInvite(group.id)}
                              className="h-9"
                            >
                              <UserPlus className="h-4 w-4" aria-hidden="true" />
                              {mode === 'invite' ? 'Invite' : 'Add member'}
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

      {/* Create group dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create a project group</DialogTitle>
            <DialogDescription>
              You will join as group leader and receive a unique reference code to share.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateGroup} className="mt-5 space-y-4">
            <Field label="Group name" htmlFor="group-name">
              <Input
                id="group-name"
                required
                minLength={2}
                maxLength={120}
                placeholder="e.g. Horizon Squad"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
              />
            </Field>
            <Field label="Focus description (optional)" htmlFor="group-desc">
              <Textarea
                id="group-desc"
                maxLength={500}
                placeholder="Briefly describe your team's project track or workflow."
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
    </div>
  );
}
