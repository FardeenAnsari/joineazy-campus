/**
 * Two-step assignment submission verification dialog.
 * Step 1 calls POST /submissions/:id/initiate ("Yes, I have submitted").
 * Step 2 unlocks only after server confirmation and calls POST /submissions/:id/confirm.
 */
import * as React from 'react';
import { Check, CheckCircle2, Copy, ExternalLink, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { apiRequest, ApiError } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import type { Assignment, SubmissionState } from '@/types';

export function TwoStepConfirmDialog({
  assignment,
  open,
  onOpenChange,
  onUpdated,
}: {
  assignment: Assignment | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onUpdated: (assignmentId: string, submission: SubmissionState) => void;
}) {
  const [step, setStep] = React.useState<1 | 2>(1);
  const [stepOneAt, setStepOneAt] = React.useState<string | null>(null);
  const [checked, setChecked] = React.useState(false);
  const [note, setNote] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [copied, setCopied] = React.useState(false);
  const [error, setError] = React.useState('');

  React.useEffect(() => {
    if (!open || !assignment) return;
    setError('');
    setCopied(false);
    setNote(assignment.mySubmission?.note ?? '');
    if (assignment.mySubmission?.status === 'step_one_verified') {
      setStep(2);
      setStepOneAt(assignment.mySubmission.stepOneAt);
      setChecked(false);
    } else if (assignment.mySubmission?.status === 'confirmed') {
      setStep(2);
      setStepOneAt(assignment.mySubmission.stepOneAt);
      setChecked(true);
    } else {
      setStep(1);
      setStepOneAt(null);
      setChecked(false);
    }
  }, [open, assignment]);

  if (!assignment) return null;

  async function copyLink() {
    if (!assignment) return;
    try {
      await navigator.clipboard.writeText(assignment.onedriveUrl);
      setCopied(true);
      toast.success('OneDrive link copied');
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      toast.error('Could not copy link automatically.');
    }
  }

  async function handleStepOne() {
    if (!assignment) return;
    setBusy(true);
    setError('');
    try {
      const res = await apiRequest<{ submission: SubmissionState }>(
        `/submissions/${assignment.id}/initiate`,
        { method: 'POST' }
      );
      setStepOneAt(res.submission.stepOneAt);
      setStep(2);
      onUpdated(assignment.id, res.submission);
      toast.message('Step 1 recorded', {
        description: 'Review and confirm below to finalize your submission.',
      });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to start verification.');
    } finally {
      setBusy(false);
    }
  }

  async function handleStepTwo() {
    if (!assignment || !checked) return;
    setBusy(true);
    setError('');
    try {
      const res = await apiRequest<{ submission: SubmissionState }>(
        `/submissions/${assignment.id}/confirm`,
        {
          method: 'POST',
          bodyJson: { confirmed: true, note: note.trim() },
        }
      );
      onUpdated(assignment.id, res.submission);
      toast.success('Submission confirmed', {
        description: `${assignment.title} is now marked complete.`,
      });
      onOpenChange(false);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to confirm submission.');
    } finally {
      setBusy(false);
    }
  }

  const isAlreadyConfirmed = assignment.mySubmission?.status === 'confirmed';

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <div className="mb-1 flex items-center gap-2">
            <Badge tone={step === 1 ? 'step1' : 'confirmed'}>
              {isAlreadyConfirmed
                ? 'Confirmed submission'
                : step === 1
                  ? 'Step 1 of 2'
                  : 'Step 2 of 2'}
            </Badge>
          </div>
          <DialogTitle>{assignment.title}</DialogTitle>
          <DialogDescription>
            Confirm only after uploading your file to the faculty OneDrive link below.
          </DialogDescription>
        </DialogHeader>

        {/* Two-step progress indicator */}
        <div className="mt-5 grid grid-cols-2 gap-3" aria-label="Verification progress">
          <div className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--canvas)] px-3 py-2.5">
            <div className="flex items-center gap-2 text-[12.5px] font-medium text-[var(--ink)]">
              <span
                className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold ${
                  step === 2 || isAlreadyConfirmed
                    ? 'bg-[var(--success)] text-white'
                    : 'bg-[var(--amber)] text-[var(--spruce-950)]'
                }`}
              >
                {step === 2 || isAlreadyConfirmed ? <Check className="h-3 w-3" /> : '1'}
              </span>
              Upload declaration
            </div>
          </div>
          <div
            className={`rounded-[var(--radius-md)] border px-3 py-2.5 ${
              step === 2
                ? 'border-[var(--success-border)] bg-[var(--success-soft)]'
                : 'border-[var(--border)] bg-[var(--canvas)] opacity-75'
            }`}
          >
            <div className="flex items-center gap-2 text-[12.5px] font-medium text-[var(--ink)]">
              <span
                className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold ${
                  isAlreadyConfirmed
                    ? 'bg-[var(--success)] text-white'
                    : step === 2
                      ? 'bg-[var(--spruce-900)] text-white'
                      : 'bg-[var(--surface-subtle)] text-[var(--ink-muted)]'
                }`}
              >
                {isAlreadyConfirmed ? <Check className="h-3 w-3" /> : '2'}
              </span>
              Final confirmation
            </div>
          </div>
        </div>

        {/* OneDrive hand-in link block */}
        <div className="mt-4 rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--canvas)] p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[12.5px] font-medium text-[var(--ink-muted)]">
              OneDrive submission folder
            </span>
            <div className="flex items-center gap-2">
              <Button variant="secondary" size="sm" onClick={copyLink} className="min-w-[84px]">
                {copied ? <Check className="h-3.5 w-3.5 text-[var(--success)]" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? 'Copied' : 'Copy'}
              </Button>
              <a
                href={assignment.onedriveUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="press-scale inline-flex h-8 items-center gap-1.5 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-3 text-[13px] font-medium text-[var(--ink)] hover:border-[var(--border-strong)]"
              >
                Open folder
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
            </div>
          </div>
          <p className="mt-2 break-all text-[12.5px] font-code text-[var(--ink-muted)]">
            {assignment.onedriveUrl}
          </p>
        </div>

        {step === 1 ? (
          <div className="mt-5 space-y-4">
            <div className="rounded-[var(--radius-lg)] border border-[var(--amber-border)] bg-[var(--amber-soft)] px-4 py-3 text-[13.5px] text-[var(--ink)]">
              Have you already uploaded your completed deliverable to OneDrive? Clicking below records Step 1 verification on the server.
            </div>

            {error ? (
              <p role="alert" className="text-[13px] text-[var(--danger)]">
                {error}
              </p>
            ) : null}

            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button variant="secondary" onClick={() => onOpenChange(false)}>
                Not yet
              </Button>
              <Button variant="amber" loading={busy} onClick={handleStepOne}>
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                Yes, I have submitted
              </Button>
            </div>
          </div>
        ) : (
          <div className="mt-5 space-y-4">
            {stepOneAt ? (
              <p className="flex items-center gap-1.5 text-[12.5px] text-[var(--success)]">
                <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                Step 1 recorded on {formatDateTime(stepOneAt)}
              </p>
            ) : null}

            <div className="flex flex-col gap-1.5">
              <label htmlFor="submission-note" className="text-[13px] font-medium text-[var(--ink)]">
                Optional submission note
              </label>
              <Textarea
                id="submission-note"
                maxLength={400}
                placeholder="e.g. Uploaded meridian-dossier-v2.pdf with diagrams."
                value={note}
                onChange={(e) => setNote(e.target.value)}
                className="min-h-[82px]"
              />
            </div>

            <label className="flex cursor-pointer items-start gap-2.5 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--canvas)] p-3 text-[13.5px] text-[var(--ink)]">
              <input
                type="checkbox"
                checked={checked}
                onChange={(e) => setChecked(e.target.checked)}
                className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--success)]"
              />
              <span>
                I confirm that my final work is uploaded to the OneDrive folder and accessible to the professor.
              </span>
            </label>

            {error ? (
              <p role="alert" className="text-[13px] text-[var(--danger)]">
                {error}
              </p>
            ) : null}

            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button variant="secondary" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button
                variant="primary"
                disabled={!checked}
                loading={busy}
                onClick={handleStepTwo}
              >
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                {isAlreadyConfirmed ? 'Update confirmation note' : 'Confirm submission'}
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
