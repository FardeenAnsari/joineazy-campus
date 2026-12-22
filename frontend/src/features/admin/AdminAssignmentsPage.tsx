/**
 * Admin assignments manager: create, edit, delete, and target assignments
 * to all students or specific groups with validated OneDrive links.
 */
import * as React from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  BookOpenCheck,
  CalendarClock,
  ChevronRight,
  ExternalLink,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import { apiRequest, ApiError } from '@/lib/api';
import { WorkspaceHeaderContours } from '@/components/backgrounds/CartographyLayers';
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
import { formatDateTime, toDatetimeLocalValue } from '@/lib/format';
import { AssignmentDetailsDialog } from './AssignmentDetailsDialog';
import type { Assignment, Group } from '@/types';

interface FormState {
  title: string;
  description: string;
  dueDateLocal: string;
  onedriveUrl: string;
  targetScope: 'all' | 'groups';
  targetGroupIds: string[];
}

function emptyForm(): FormState {
  return {
    title: '',
    description: '',
    dueDateLocal: toDatetimeLocalValue(),
    onedriveUrl: 'https://onedrive.live.com/?id=',
    targetScope: 'all',
    targetGroupIds: [],
  };
}

export function AdminAssignmentsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [assignments, setAssignments] = React.useState<Assignment[]>([]);
  const [groups, setGroups] = React.useState<Group[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState('');

  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<Assignment | null>(null);
  const [form, setForm] = React.useState<FormState>(emptyForm);
  const [formError, setFormError] = React.useState('');
  const [saving, setSaving] = React.useState(false);

  const [deleteTarget, setDeleteTarget] = React.useState<Assignment | null>(null);
  const [deleting, setDeleting] = React.useState(false);

  // Tracks which assignment card is open in the submission details popup.
  const [selectedAssignment, setSelectedAssignment] = React.useState<Assignment | null>(null);

  const load = React.useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [aRes, gRes] = await Promise.all([
        apiRequest<{ assignments: Assignment[] }>('/assignments'),
        apiRequest<{ groups: Group[] }>('/groups'),
      ]);
      setAssignments(aRes.assignments);
      setGroups(gRes.groups);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load assignments.');
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    load();
  }, [load]);

  // Honor `?create=1` shortcut from the overview panel.
  React.useEffect(() => {
    if (searchParams.get('create') === '1') {
      openCreate();
      const next = new URLSearchParams(searchParams);
      next.delete('create');
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  function openCreate() {
    setEditing(null);
    setForm(emptyForm());
    setFormError('');
    setDialogOpen(true);
  }

  function openEdit(a: Assignment) {
    setEditing(a);
    setForm({
      title: a.title,
      description: a.description,
      dueDateLocal: toDatetimeLocalValue(a.dueDate),
      onedriveUrl: a.onedriveUrl,
      targetScope: a.targetScope,
      targetGroupIds: a.targetGroups.map((g) => g.id),
    });
    setFormError('');
    setDialogOpen(true);
  }

  function toggleGroupSelection(groupId: string) {
    setForm((prev) => {
      const has = prev.targetGroupIds.includes(groupId);
      return {
        ...prev,
        targetGroupIds: has
          ? prev.targetGroupIds.filter((id) => id !== groupId)
          : [...prev.targetGroupIds, groupId],
      };
    });
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setFormError('');

    if (form.targetScope === 'groups' && form.targetGroupIds.length === 0) {
      setFormError('Select at least one group when targeting specific groups.');
      return;
    }

    const dueIso = new Date(form.dueDateLocal).toISOString();
    setSaving(true);
    try {
      const payload = {
        title: form.title.trim(),
        description: form.description.trim(),
        dueDate: dueIso,
        onedriveUrl: form.onedriveUrl.trim(),
        targetScope: form.targetScope,
        targetGroupIds: form.targetScope === 'groups' ? form.targetGroupIds : [],
      };
      if (editing) {
        await apiRequest(`/assignments/${editing.id}`, { method: 'PUT', bodyJson: payload });
        toast.success('Assignment updated');
      } else {
        await apiRequest('/assignments', { method: 'POST', bodyJson: payload });
        toast.success('Assignment published');
      }
      setDialogOpen(false);
      await load();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Unable to save assignment.');
    } finally {
      setSaving(false);
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await apiRequest(`/assignments/${deleteTarget.id}`, { method: 'DELETE' });
      toast.success('Assignment deleted');
      setDeleteTarget(null);
      await load();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not delete assignment.');
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-6">
      <header className="relative overflow-hidden border-b border-[var(--border)] bg-[var(--canvas)] px-5 pb-6 pt-7 sm:px-8">
        <WorkspaceHeaderContours />
        <div className="relative z-10 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="font-display text-[30px] font-semibold leading-[1.15] tracking-[-0.025em] text-[var(--ink)] sm:text-[34px]">
              Assignments
            </h1>
            <p className="mt-1.5 max-w-xl text-[14.5px] text-[var(--ink-muted)]">
              Publish work to all students or selected studios and manage OneDrive submission folders.
            </p>
          </div>
          <Button variant="primary" onClick={openCreate}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            New assignment
          </Button>
        </div>
      </header>

      <div className="px-5 sm:px-8">
        {loading ? (
          <CardSkeleton rows={3} />
        ) : error ? (
          <ErrorState message={error} onRetry={load} />
        ) : assignments.length === 0 ? (
          <EmptyState
            icon={<BookOpenCheck className="h-5 w-5" aria-hidden="true" />}
            title="No assignments published yet"
            description="Create your first assignment with a due date, OneDrive link, and target audience."
            action={
              <Button variant="primary" onClick={openCreate}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                Publish assignment
              </Button>
            }
          />
        ) : (
          <div className="space-y-3.5">
            {assignments.map((a) => {
              const expected = a.stats?.expectedCount ?? 0;
              const confirmed = a.stats?.confirmedCount ?? 0;
              const pct = expected > 0 ? Math.round((confirmed / expected) * 100) : 0;

              return (
                <article
                  key={a.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => setSelectedAssignment(a)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedAssignment(a);
                    }
                  }}
                  aria-label={`View submission details for ${a.title}`}
                  className="group cursor-pointer rounded-[var(--radius-xl)] border border-[var(--border)] bg-[var(--surface)] p-5 transition-[border-color,background-color] duration-150 hover:border-[var(--amber-border)] hover:bg-[var(--surface-tint)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--amber)] sm:p-6"
                >
                  <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge tone="neutral">
                          <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
                          {formatDateTime(a.dueDate)}
                        </Badge>
                        <Badge tone={a.targetScope === 'all' ? 'teal' : 'step1'}>
                          {a.targetScope === 'all'
                            ? 'All students'
                            : `Groups: ${a.targetGroups.map((g) => g.name).join(', ')}`}
                        </Badge>
                      </div>
                      <h2 className="mt-2.5 font-display text-[20px] font-semibold tracking-[-0.015em] text-[var(--ink)] group-hover:text-[var(--spruce-900)]">
                        {a.title}
                      </h2>
                      <p className="mt-1 max-w-[72ch] text-[14px] leading-relaxed text-[var(--ink-muted)]">
                        {a.description}
                      </p>
                      <a
                        href={a.onedriveUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        className="mt-2.5 inline-flex max-w-full items-center gap-1.5 break-all font-code text-[12.5px] text-[var(--amber-text)] hover:underline"
                      >
                        <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        {a.onedriveUrl}
                      </a>
                    </div>

                    <div
                      className="flex shrink-0 items-center gap-2"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <Button variant="secondary" size="sm" onClick={() => openEdit(a)}>
                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        Edit
                      </Button>
                      <Button variant="danger" size="sm" onClick={() => setDeleteTarget(a)}>
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Delete
                      </Button>
                    </div>
                  </div>

                  <div className="mt-5 border-t border-[var(--border)] pt-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[12.5px] tabular-nums">
                      <span className="text-[var(--ink-muted)]">
                        {confirmed} of {expected} expected confirmed
                        {a.stats?.stepOneCount ? ` · ${a.stats.stepOneCount} awaiting Step 2` : ''}
                      </span>
                      <span className="inline-flex items-center gap-1 font-medium text-[var(--amber-text)]">
                        {pct}% · View details
                        <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </span>
                    </div>
                    <ProgressBar
                      value={pct}
                      tone={pct === 100 ? 'emerald' : 'amber'}
                      label={`Completion for ${a.title}`}
                      className="mt-2"
                    />
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      {/* Create / Edit dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>{editing ? 'Edit assignment' : 'Publish new assignment'}</DialogTitle>
            <DialogDescription>
              Provide clear instructions, a valid OneDrive submission URL, and select who receives this assignment.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSave} className="mt-5 space-y-4">
            <Field label="Title" htmlFor="asgn-title">
              <Input
                id="asgn-title"
                required
                minLength={3}
                maxLength={180}
                placeholder="e.g. Cloud Deployment Runbook"
                value={form.title}
                onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
              />
            </Field>

            <Field label="Instructions / description" htmlFor="asgn-desc">
              <Textarea
                id="asgn-desc"
                required
                minLength={10}
                maxLength={4000}
                placeholder="Explain deliverables, naming conventions, and grading criteria."
                value={form.description}
                onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
              />
            </Field>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Due date & time" htmlFor="asgn-due">
                <Input
                  id="asgn-due"
                  type="datetime-local"
                  required
                  value={form.dueDateLocal}
                  onChange={(e) => setForm((p) => ({ ...p, dueDateLocal: e.target.value }))}
                />
              </Field>
              <Field label="Assign to">
                <div className="grid grid-cols-2 gap-1 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--canvas)] p-1">
                  <button
                    type="button"
                    onClick={() => setForm((p) => ({ ...p, targetScope: 'all' }))}
                    className={`rounded-[var(--radius-sm)] py-1.5 text-[13px] font-medium cursor-pointer ${
                      form.targetScope === 'all'
                        ? 'bg-[var(--spruce-900)] text-[var(--ink-on-dark)]'
                        : 'text-[var(--ink-muted)]'
                    }`}
                  >
                    All students
                  </button>
                  <button
                    type="button"
                    onClick={() => setForm((p) => ({ ...p, targetScope: 'groups' }))}
                    className={`rounded-[var(--radius-sm)] py-1.5 text-[13px] font-medium cursor-pointer ${
                      form.targetScope === 'groups'
                        ? 'bg-[var(--spruce-900)] text-[var(--ink-on-dark)]'
                        : 'text-[var(--ink-muted)]'
                    }`}
                  >
                    Specific groups
                  </button>
                </div>
              </Field>
            </div>

            {form.targetScope === 'groups' ? (
              <div className="rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--canvas)] p-3.5">
                <div className="mb-2 text-[13px] font-medium text-[var(--ink)]">Select target groups</div>
                {groups.length === 0 ? (
                  <p className="text-[13px] text-[var(--ink-muted)]">No student groups exist yet.</p>
                ) : (
                  <div className="grid gap-2 sm:grid-cols-2">
                    {groups.map((g) => (
                      <label
                        key={g.id}
                        className="flex cursor-pointer items-center gap-2 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-[13px]"
                      >
                        <input
                          type="checkbox"
                          checked={form.targetGroupIds.includes(g.id)}
                          onChange={() => toggleGroupSelection(g.id)}
                          className="h-4 w-4 accent-[var(--amber)]"
                        />
                        <span className="min-w-0 truncate font-medium text-[var(--ink)]">{g.name}</span>
                        <span className="ml-auto shrink-0 font-code text-[11.5px] text-[var(--ink-muted)]">
                          {g.code}
                        </span>
                      </label>
                    ))}
                  </div>
                )}
              </div>
            ) : null}

            <Field label="OneDrive submission link" htmlFor="asgn-url">
              <Input
                id="asgn-url"
                type="url"
                required
                placeholder="https://onedrive.live.com/?id=..."
                value={form.onedriveUrl}
                onChange={(e) => setForm((p) => ({ ...p, onedriveUrl: e.target.value }))}
              />
            </Field>

            {formError ? (
              <p role="alert" className="text-[13px] text-[var(--danger)]">
                {formError}
              </p>
            ) : null}

            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button variant="secondary" onClick={() => setDialogOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" loading={saving}>
                {editing ? 'Save changes' : 'Publish assignment'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Confirm delete dialog */}
      <Dialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Delete assignment?</DialogTitle>
            <DialogDescription>
              This permanently removes <strong className="text-[var(--ink)]">{deleteTarget?.title}</strong> and all linked submission confirmations.
            </DialogDescription>
          </DialogHeader>
          <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="secondary" onClick={() => setDeleteTarget(null)}>
              Cancel
            </Button>
            <Button variant="danger" loading={deleting} onClick={confirmDelete}>
              Delete permanently
            </Button>
          </div>
        </DialogContent>
      </Dialog>
      {/* Assignment details & group-wise / student-wise submissions popup */}
      <AssignmentDetailsDialog
        assignment={selectedAssignment}
        open={Boolean(selectedAssignment)}
        onOpenChange={(open) => {
          if (!open) setSelectedAssignment(null);
        }}
        onEdit={openEdit}
      />
    </div>
  );
}
