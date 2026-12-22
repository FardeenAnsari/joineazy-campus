/**
 * Shared data-state components (Loading skeletons, Empty states, Error recovery).
 * Guarantees every screen covers loading, empty, error, and full states cleanly.
 */
import * as React from 'react';
import { AlertCircle, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export function Skeleton({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        'animate-pulse rounded-[var(--radius-md)] bg-[var(--surface-subtle)]',
        className
      )}
    />
  );
}

export function CardSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="space-y-3">
      {Array.from({ length: rows }).map((_, i) => (
        <div
          key={i}
          className="rounded-[var(--radius-xl)] border border-[var(--border)] bg-[var(--surface)] p-5"
        >
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0 flex-1 space-y-2">
              <Skeleton className="h-5 w-2/3" />
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-4/5" />
            </div>
            <Skeleton className="h-6 w-24 shrink-0" />
          </div>
          <div className="mt-5 flex items-center justify-between gap-4">
            <Skeleton className="h-2 w-48" />
            <Skeleton className="h-9 w-32" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center rounded-[var(--radius-xl)] border border-dashed border-[var(--border-strong)] bg-[var(--surface)] px-6 py-12 text-center',
        className
      )}
    >
      <div className="mb-3 inline-flex h-11 w-11 items-center justify-center rounded-[var(--radius-lg)] bg-[var(--surface-subtle)] text-[var(--ink-muted)]">
        {icon}
      </div>
      <h3 className="font-display text-lg font-semibold tracking-[-0.015em] text-[var(--ink)]">
        {title}
      </h3>
      <p className="mt-1.5 max-w-md text-sm text-[var(--ink-muted)]">{description}</p>
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}

export function ErrorState({
  message,
  onRetry,
  className,
}: {
  message: string;
  onRetry: () => void;
  className?: string;
}) {
  return (
    <div
      role="alert"
      className={cn(
        'flex flex-col items-center justify-center rounded-[var(--radius-xl)] border border-[var(--danger-border)] bg-[var(--surface)] px-6 py-10 text-center',
        className
      )}
    >
      <div className="mb-3 inline-flex h-10 w-10 items-center justify-center rounded-[var(--radius-lg)] bg-[var(--danger-soft)] text-[var(--danger)]">
        <AlertCircle className="h-5 w-5" aria-hidden="true" />
      </div>
      <h3 className="font-display text-base font-semibold text-[var(--ink)]">Unable to load data</h3>
      <p className="mt-1 max-w-md text-sm text-[var(--ink-muted)]">{message}</p>
      <Button variant="secondary" size="sm" onClick={onRetry} className="mt-4">
        <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
        Try again
      </Button>
    </div>
  );
}
