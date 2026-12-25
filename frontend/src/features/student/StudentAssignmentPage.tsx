/**
 * Student assignment detail page (/student/assignments/:id).
 * Serves both Individual and Group assignments with a unified visual vocabulary:
 *   - DeadlineHorizon (Signature Moment #5)
 *   - GroupAckRelay with 10s visibility-aware ETag polling (Signature Moment #3)
 *   - InkStamp completion animation firing before success toast (Signature Moment #4)
 *   - Server-enforced leader-only acknowledgement with friendly waiting state for non-leaders
 */
import * as React from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  Crown,
  ExternalLink,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { toast } from 'sonner';
import { apiPollWithEtag, apiRequest, ApiError } from '@/lib/api';
import { getCached, invalidateCache, setCached } from '@/lib/queryCache';
import { WorkspaceHeaderContours } from '@/components/backgrounds/CartographyLayers';
import { DeadlineHorizon } from '@/components/campus/DeadlineHorizon';
import { GroupAckRelay } from '@/components/campus/GroupAckRelay';
import { GroupConstellation } from '@/components/campus/GroupConstellation';
import { InkStamp } from '@/components/campus/InkStamp';
import { SubmissionStatusBadge, SubmissionTypeBadge } from '@/components/campus/StatusBadge';
import { Button } from '@/components/ui/button';
import { Field, Textarea } from '@/components/ui/input';
import { ProgressBar } from '@/components/ui/progress';
import { CardSkeleton, ErrorState } from '@/components/ui/states';
import { formatDateTime } from '@/lib/format';
import type { AssignmentDetail, AssignmentStatusPoll, SubmissionDetail } from '@/types';

const POLL_INTERVAL_MS = 10_000;

export function StudentAssignmentPage() {
  const { id: assignmentId } = useParams<{ id: string }>();
  const cacheKey = assignmentId ? `/assignments/${assignmentId}` : '';
  const initialDetail = cacheKey ? getCached<AssignmentDetail>(cacheKey) : null;
  const [detail, setDetail] = React.useState<AssignmentDetail | null>(initialDetail);
  const [loading, setLoading] = React.useState(!initialDetail);
  const [error, setError] = React.useState('');

  const [note, setNote] = React.useState(initialDetail?.submission?.note ?? '');
  const [ackChecked, setAckChecked] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);
  const [acknowledging, setAcknowledging] = React.useState(false);

  const [stampKey, setStampKey] = React.useState(0);
  const [relayTrigger, setRelayTrigger] = React.useState(0);
  const pendingToastRef = React.useRef<string | null>(null);
  const etagRef = React.useRef<string | null>(null);
  const prevStatusRef = React.useRef<string | null>(initialDetail?.myStatus ?? null);

  const loadDetail = React.useCallback(async () => {
    if (!assignmentId) return;
    if (!getCached(`/assignments/${assignmentId}`)) setLoading(true);
    setError('');
    try {
      const res = await apiPollWithEtag<AssignmentDetail>(`/assignments/${assignmentId}`, null);
      if (res.data) {
        etagRef.current = res.etag;
        prevStatusRef.current = res.data.myStatus;
        setCached(`/assignments/${assignmentId}`, res.data);
        setDetail(res.data);
        setNote(res.data.submission?.note ?? '');
      }
    } catch (err) {
      if (!getCached(`/assignments/${assignmentId}`)) {
        setError(err instanceof ApiError ? err.message : 'Unable to load assignment.');
      }
    } finally {
      setLoading(false);
    }
  }, [assignmentId]);

  React.useEffect(() => {
    loadDetail();
  }, [loadDetail]);

  // Visibility-aware 10s ETag poll so group members feel the leader's acknowledgement live.
  React.useEffect(() => {
    if (!assignmentId || !detail || detail.submissionType !== 'group' || detail.needsGroup) return;

    let timer: number | undefined;
    let active = true;
    let controller: AbortController | null = null;

    async function poll() {
      if (!active || document.hidden) return;
      controller = new AbortController();
      try {
        const res = await apiPollWithEtag<AssignmentStatusPoll>(
          `/assignments/${assignmentId}/status`,
          etagRef.current,
          controller.signal
        );
        if (!active || res.notModified || !res.data) return;

        etagRef.current = res.etag;
        const nextStatus = res.data.status;
        const transitionedToAck =
          prevStatusRef.current !== 'acknowledged' && nextStatus === 'acknowledged';
        prevStatusRef.current = nextStatus;

        setDetail((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            myStatus: res.data!.status,
            isOverdue: res.data!.isOverdue,
            isLate: res.data!.isLate,
            canSubmit: res.data!.canSubmit,
            canAcknowledge: res.data!.canAcknowledge,
            waitingForLeaderName: res.data!.waitingForLeaderName,
            joinedAfterAck: res.data!.joinedAfterAck,
            myGroup: prev.myGroup
              ? {
                  ...prev.myGroup,
                  leaderId: res.data!.leaderId ?? prev.myGroup.leaderId,
                  leaderName: res.data!.leaderName ?? prev.myGroup.leaderName,
                  members: res.data!.members.length > 0 ? res.data!.members : prev.myGroup.members,
                }
              : prev.myGroup,
            submission: res.data!.submittedAt
              ? {
                  assignmentId: prev.id,
                  targetType: prev.submissionType,
                  groupId: prev.myGroup?.id ?? null,
                  status: res.data!.status === 'acknowledged' ? 'acknowledged' : 'submitted',
                  submittedBy: prev.submission?.submittedBy ?? '',
                  submittedByName: res.data!.submittedByName ?? '',
                  submittedAt: res.data!.submittedAt,
                  acknowledgedBy: prev.submission?.acknowledgedBy ?? null,
                  acknowledgedByName: res.data!.acknowledgedByName,
                  acknowledgedAt: res.data!.acknowledgedAt,
                  isLate: res.data!.isLate,
                  note: prev.submission?.note ?? '',
                }
              : prev.submission,
          };
        });

        if (transitionedToAck) {
          pendingToastRef.current = res.data.acknowledgedByName
            ? `${res.data.acknowledgedByName} acknowledged for the group.`
            : 'Group submission acknowledged.';
          setRelayTrigger((k) => k + 1);
          setStampKey((k) => k + 1);
        }
      } catch {
        // Silent retry on transient network error during background poll.
      }
    }

    const start = () => {
      timer = window.setInterval(poll, POLL_INTERVAL_MS);
    };
    const onVisibility = () => {
      if (!document.hidden) poll();
    };

    start();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      active = false;
      if (timer) window.clearInterval(timer);
      controller?.abort();
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [assignmentId, detail?.id, detail?.submissionType, detail?.needsGroup]);

  async function handleSubmit() {
    if (!assignmentId) return;
    setSubmitting(true);
    try {
      const res = await apiRequest<{ submission: SubmissionDetail }>(
        `/assignments/${assignmentId}/submit`,
        { method: 'POST', bodyJson: { note: note.trim() } }
      );
      toast.success(
        detail?.submissionType === 'group'
          ? 'Group submission recorded — awaiting leader acknowledgement'
          : 'Submitted — complete final acknowledgement below'
      );
      prevStatusRef.current = res.submission.status;
      etagRef.current = null;
      invalidateCache('/courses');
      invalidateCache('/submissions');
      await loadDetail();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not record submission.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleAcknowledge() {
    if (!assignmentId || !ackChecked) return;
    setAcknowledging(true);
    try {
      const res = await apiRequest<{ submission: SubmissionDetail }>(
        `/assignments/${assignmentId}/acknowledge`,
        { method: 'POST', bodyJson: { confirmed: true, note: note.trim() } }
      );
      prevStatusRef.current = res.submission.status;
      etagRef.current = null;
      invalidateCache('/courses');
      invalidateCache('/submissions');
      pendingToastRef.current =
        detail?.submissionType === 'group'
          ? 'Acknowledged for the entire group'
          : 'Submission acknowledged';
      setDetail((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          myStatus: 'acknowledged',
          isOverdue: false,
          isLate: res.submission.isLate,
          canSubmit: false,
          canAcknowledge: false,
          waitingForLeaderName: null,
          submission: res.submission,
        };
      });
      setRelayTrigger((k) => k + 1);
      setStampKey((k) => k + 1);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not acknowledge submission.');
      await loadDetail();
    } finally {
      setAcknowledging(false);
    }
  }

  const progressPct =
    detail?.myStatus === 'acknowledged' ? 100 : detail?.myStatus === 'submitted' ? 50 : 0;

  return (
    <div className="space-y-6 page-unfold">
      <header className="relative overflow-hidden border-b border-[var(--border)] bg-[var(--canvas)] px-5 pb-6 pt-6 sm:px-8">
        <WorkspaceHeaderContours />
        <div className="relative z-10">
          <Link
            to={detail ? `/student/courses/${detail.courseId}` : '/student'}
            className="inline-flex min-h-[36px] items-center gap-1.5 text-[13px] font-medium text-[var(--ink-muted)] hover:text-[var(--ink)]"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            {detail ? `${detail.course.code} · ${detail.course.title}` : 'Back to courses'}
          </Link>

          {detail ? (
            <div className="mt-3 flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <SubmissionTypeBadge type={detail.submissionType} />
                  <SubmissionStatusBadge
                    status={detail.myStatus}
                    isOverdue={detail.isOverdue}
                    isLate={detail.isLate}
                  />
                  {detail.targetScope === 'groups' ? (
                    <span className="text-[12px] text-[var(--ink-muted)]">Selected groups</span>
                  ) : null}
                </div>
                <h1
                  className="mt-3 font-display text-[clamp(1.75rem,3.4vw,2.5rem)] font-medium leading-[1.1] text-[var(--ink)]"
                  style={{ viewTransitionName: `asgn-title-${detail.id}` } as React.CSSProperties}
                >
                  {detail.title}
                </h1>
                <p className="mt-2 max-w-[72ch] text-[14.5px] leading-relaxed text-[var(--ink-muted)]">
                  {detail.description}
                </p>
              </div>

              <a
                href={detail.onedriveUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="press-scale inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-4 text-[13.5px] font-semibold text-[var(--ink)] hover:border-[var(--amber-border)]"
              >
                Open OneDrive folder
                <ExternalLink className="h-4 w-4 text-[var(--amber-text)]" aria-hidden="true" />
              </a>
            </div>
          ) : null}
        </div>
      </header>

      <div className="space-y-6 px-5 sm:px-8">
        {loading ? (
          <CardSkeleton rows={2} />
        ) : error || !detail ? (
          <ErrorState message={error || 'Assignment not found.'} onRetry={loadDetail} />
        ) : (
          <div className="grid gap-6 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
            {/* Primary workflow panel */}
            <section className="space-y-5 rounded-[var(--radius-xl)] border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6">
              <div>
                <div className="flex items-center justify-between gap-2 text-[13px]">
                  <span className="font-medium text-[var(--ink)]">Submission progress</span>
                  <span className="font-semibold text-[var(--ink)] tabular-nums">{progressPct}%</span>
                </div>
                <ProgressBar
                  value={progressPct}
                  tone={progressPct === 100 ? 'emerald' : 'amber'}
                  label="Assignment workflow progress"
                  className="mt-2"
                />
                {/* 3-stage Journey elevation stepper (distinguishes OneDrive link from recorded submission) */}
                <ol className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-3">
                  {[
                    {
                      step: '01',
                      label: 'Upload to OneDrive',
                      hint: 'External folder link',
                      done: detail.myStatus !== 'pending',
                      active: detail.myStatus === 'pending',
                    },
                    {
                      step: '02',
                      label: 'Submitted',
                      hint: detail.submissionType === 'group' ? 'Any active member' : 'Self-reported',
                      done: detail.myStatus === 'submitted' || detail.myStatus === 'acknowledged',
                      active: detail.myStatus === 'submitted',
                    },
                    {
                      step: '03',
                      label: 'Acknowledged',
                      hint: detail.submissionType === 'group' ? 'Leader verifies once' : 'Final confirmation',
                      done: detail.myStatus === 'acknowledged',
                      active: detail.myStatus === 'acknowledged',
                    },
                  ].map((stage) => (
                    <li
                      key={stage.step}
                      className={
                        stage.done
                          ? 'rounded-[var(--radius-md)] border border-[var(--success-border)] bg-[var(--success-soft)] px-3 py-2.5'
                          : stage.active
                            ? 'rounded-[var(--radius-md)] border border-[var(--amber-border)] bg-[var(--amber-soft)] px-3 py-2.5'
                            : 'rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--ivory)] px-3 py-2.5'
                      }
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-code text-[10.5px] font-medium text-[var(--ink-subtle)]">
                          STAGE {stage.step}
                        </span>
                        {stage.done ? (
                          <CheckCircle2 className="h-3.5 w-3.5 text-[var(--success)]" aria-hidden="true" />
                        ) : null}
                      </div>
                      <div className="mt-1 text-[13px] font-semibold text-[var(--ink)]">
                        {stage.label}
                      </div>
                      <div className="text-[11.5px] text-[var(--ink-muted)]">{stage.hint}</div>
                    </li>
                  ))}
                </ol>
              </div>

              <DeadlineHorizon
                createdAt={detail.createdAt}
                dueDate={detail.dueDate}
                acknowledged={detail.myStatus === 'acknowledged'}
                className="border-t border-[var(--border)] pt-4"
              />

              {/* Contextual action state */}
              <div className="border-t border-[var(--border)] pt-5">
                {detail.needsGroup ? (
                  <div className="rounded-[var(--radius-lg)] border border-[var(--amber-border)] bg-[var(--amber-soft)] p-5">
                    <div className="flex items-start gap-3">
                      <Users className="mt-0.5 h-5 w-5 shrink-0 text-[var(--amber-text)]" aria-hidden="true" />
                      <div>
                        <h2 className="font-display text-[17px] font-semibold text-[var(--ink)]">
                          Join or form a group in {detail.course.code}
                        </h2>
                        <p className="mt-1 text-[13.5px] leading-relaxed text-[var(--ink-muted)]">
                          This is a group assignment. Create a team or accept an invitation in {detail.course.code} before recording your submission.
                        </p>
                        <Link
                          to={`/student/courses/${detail.courseId}#group`}
                          className="press-scale mt-4 inline-flex min-h-[42px] items-center gap-2 rounded-[var(--radius-md)] bg-[var(--spruce-900)] px-4 text-[13.5px] font-medium text-[var(--ink-on-dark)] hover:bg-[var(--spruce-850)]"
                        >
                          Form or join a group
                        </Link>
                      </div>
                    </div>
                  </div>
                ) : detail.myStatus === 'pending' ? (
                  <div className="space-y-4">
                    <div>
                      <h2 className="font-display text-[18px] font-semibold text-[var(--ink)]">
                        {detail.submissionType === 'group'
                          ? 'Step 1: Mark group work submitted'
                          : 'Step 1: Mark your work submitted'}
                      </h2>
                      <p className="mt-1 text-[13.5px] text-[var(--ink-muted)]">
                        {detail.submissionType === 'group'
                          ? `Upload your team deliverable to OneDrive first. Any active member of ${detail.myGroup?.name} can mark it submitted.`
                          : 'Upload your deliverable to the OneDrive folder above, then mark it submitted here.'}
                      </p>
                      {detail.isOverdue ? (
                        <p className="mt-2 text-[13px] font-medium text-[var(--danger)]">
                          The deadline has passed. You can still submit — it will be marked late.
                        </p>
                      ) : null}
                    </div>

                    <Field label="Optional hand-in note" htmlFor="sub-note">
                      <Textarea
                        id="sub-note"
                        maxLength={400}
                        placeholder="File name, version, or quick note for your teammate/professor."
                        value={note}
                        onChange={(e) => setNote(e.target.value)}
                      />
                    </Field>

                    <Button
                      variant="primary"
                      size="lg"
                      loading={submitting}
                      onClick={handleSubmit}
                      className="min-h-[44px] w-full sm:w-auto"
                    >
                      <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                      Yes, I have submitted
                    </Button>
                  </div>
                ) : detail.myStatus === 'submitted' && detail.waitingForLeaderName ? (
                  <div
                    role="status"
                    aria-live="polite"
                    className="rounded-[var(--radius-lg)] border border-[var(--amber-border)] bg-[var(--amber-soft)] p-5"
                  >
                    <div className="flex items-start gap-3">
                      <Clock className="mt-0.5 h-5 w-5 shrink-0 text-[var(--amber-text)]" aria-hidden="true" />
                      <div className="space-y-1.5">
                        <h2 className="font-display text-[17px] font-semibold text-[var(--ink)]">
                          Waiting for {detail.waitingForLeaderName} to acknowledge
                        </h2>
                        <p className="text-[13.5px] leading-relaxed text-[var(--ink-muted)]">
                          Submitted by <strong className="text-[var(--ink)]">{detail.submission?.submittedByName}</strong> on{' '}
                          {formatDateTime(detail.submission?.submittedAt)}. Only the group leader can complete final acknowledgement. This page updates automatically.
                        </p>
                        {detail.submission?.note ? (
                          <p className="text-[13px] text-[var(--ink-muted)]">
                            Note: {detail.submission.note}
                          </p>
                        ) : null}
                      </div>
                    </div>
                  </div>
                ) : detail.myStatus === 'submitted' && detail.canAcknowledge ? (
                  <div className="space-y-4">
                    <div>
                      <h2 className="font-display text-[18px] font-semibold text-[var(--ink)]">
                        {detail.submissionType === 'group'
                          ? `Step 2: Acknowledge for ${detail.myGroup?.name}`
                          : 'Step 2: Acknowledge submission'}
                      </h2>
                      <p className="mt-1 text-[13.5px] text-[var(--ink-muted)]">
                        Submitted by <strong className="text-[var(--ink)]">{detail.submission?.submittedByName}</strong> on{' '}
                        {formatDateTime(detail.submission?.submittedAt)}.
                        {detail.submissionType === 'group'
                          ? ' Your acknowledgement applies once and updates every member’s view.'
                          : ' Confirm the upload is final to complete this assignment.'}
                      </p>
                    </div>

                    <label className="flex min-h-[44px] cursor-pointer items-start gap-3 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--canvas)] p-3.5 text-[13.5px]">
                      <input
                        type="checkbox"
                        checked={ackChecked}
                        onChange={(e) => setAckChecked(e.target.checked)}
                        className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--success)]"
                      />
                      <span className="text-[var(--ink)]">
                        I verify the final file is uploaded in OneDrive and ready for grading.
                      </span>
                    </label>

                    <Field label="Acknowledgement note (optional)" htmlFor="ack-note">
                      <Textarea
                        id="ack-note"
                        maxLength={400}
                        placeholder="Add confirmation note or final filename."
                        value={note}
                        onChange={(e) => setNote(e.target.value)}
                      />
                    </Field>

                    <Button
                      variant="amber"
                      size="lg"
                      disabled={!ackChecked}
                      loading={acknowledging}
                      onClick={handleAcknowledge}
                      className="min-h-[44px] w-full sm:w-auto"
                    >
                      <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                      {detail.submissionType === 'group'
                        ? 'Acknowledge for group'
                        : 'Acknowledge submission'}
                    </Button>
                  </div>
                ) : (
                  <div className="rounded-[var(--radius-lg)] border border-[var(--success-border)] bg-[var(--success-soft)] p-5">
                    <div className="flex items-start gap-4">
                      <InkStamp
                        animateKey={stampKey}
                        onSettled={() => {
                          if (pendingToastRef.current) {
                            toast.success(pendingToastRef.current);
                            pendingToastRef.current = null;
                          }
                        }}
                      />
                      <div className="min-w-0 flex-1 space-y-1">
                        <h2 className="font-display text-[18px] font-semibold text-[var(--ink)]">
                          {detail.submissionType === 'group'
                            ? 'Group submission acknowledged'
                            : 'Submission acknowledged'}
                        </h2>
                        <p className="text-[13.5px] text-[var(--ink-muted)] tabular-nums">
                          Submitted by <strong className="text-[var(--ink)]">{detail.submission?.submittedByName}</strong> (
                          {formatDateTime(detail.submission?.submittedAt)}) · Acknowledged by{' '}
                          <strong className="text-[var(--ink)]">{detail.submission?.acknowledgedByName}</strong> (
                          {formatDateTime(detail.submission?.acknowledgedAt)})
                        </p>
                        {detail.joinedAfterAck ? (
                          <p className="pt-1 text-[12.5px] font-medium text-[var(--amber-text)]">
                            Acknowledged before you joined {detail.myGroup?.name}; status inherited from the group record.
                          </p>
                        ) : null}
                        {detail.submission?.note ? (
                          <p className="pt-1 text-[13px] text-[var(--ink-muted)]">
                            Note: {detail.submission.note}
                          </p>
                        ) : null}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </section>

            {/* Right context sidebar: group relay or individual summary */}
            <aside className="space-y-4">
              {detail.submissionType === 'group' && detail.myGroup ? (
                <section className="rounded-[var(--radius-xl)] border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6">
                  <div className="flex items-start justify-between gap-3 rounded-[var(--radius-lg)] bg-[var(--spruce-900)] p-4 text-[var(--ink-on-dark)]">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 font-code text-[10.5px] tracking-[0.06em] text-[var(--amber)]">
                        <Crown className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        {detail.myGroup.code}
                      </div>
                      <h2 className="mt-1 truncate font-display-sm text-[19px] font-medium text-[var(--ink-on-dark)]">
                        {detail.myGroup.name}
                      </h2>
                      <p className="mt-0.5 text-[12.5px] text-[var(--ink-on-dark-muted)]">
                        Leader: <span className="font-medium text-[var(--ink-on-dark)]">{detail.myGroup.leaderName}</span>
                      </p>
                    </div>
                    <GroupConstellation
                      memberCount={detail.myGroup.members.filter((m) => m.status === 'active').length}
                      acknowledged={detail.myStatus === 'acknowledged'}
                    />
                  </div>

                  <GroupAckRelay
                    members={detail.myGroup.members}
                    leaderId={detail.myGroup.leaderId}
                    acknowledged={detail.myStatus === 'acknowledged'}
                    acknowledgedByName={detail.submission?.acknowledgedByName}
                    relayTrigger={relayTrigger}
                    className="mt-5"
                  />

                  <p className="mt-4 text-[12.5px] leading-relaxed text-[var(--ink-muted)]">
                    Any active member can submit. Only the group leader acknowledges, and that single record updates everyone in this roster.
                  </p>
                </section>
              ) : (
                <section className="rounded-[var(--radius-xl)] border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6">
                  <h2 className="font-display text-[17px] font-semibold text-[var(--ink)]">
                    Assignment details
                  </h2>
                  <dl className="mt-4 space-y-3 text-[13.5px]">
                    <div className="flex justify-between gap-3">
                      <dt className="text-[var(--ink-muted)]">Course</dt>
                      <dd className="text-right font-medium text-[var(--ink)]">
                        {detail.course.code}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt className="text-[var(--ink-muted)]">Professor</dt>
                      <dd className="text-right text-[var(--ink)]">{detail.course.professorName}</dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt className="text-[var(--ink-muted)]">Type</dt>
                      <dd className="text-right capitalize text-[var(--ink)]">{detail.submissionType}</dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt className="text-[var(--ink-muted)]">Deadline</dt>
                      <dd className="text-right font-code text-[12px] text-[var(--ink)] tabular-nums">
                        {formatDateTime(detail.dueDate)}
                      </dd>
                    </div>
                  </dl>
                </section>
              )}
            </aside>
          </div>
        )}
      </div>
    </div>
  );
}
