/**
 * Sentence-case status and metadata badges (no tracked uppercase eyebrows, no decorative dots).
 */
import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const badgeVariants = cva(
  'inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[var(--radius-sm)] border px-2 py-0.5 text-[12px] font-medium leading-5',
  {
    variants: {
      tone: {
        neutral: 'border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--ink-muted)]',
        confirmed: 'border-[var(--success-border)] bg-[var(--success-soft)] text-[var(--success)]',
        confirmedDark:
          'border-[var(--success-dark-border)] bg-[var(--success-dark-soft)] text-[var(--success-dark)]',
        step1: 'border-[var(--warning-border)] bg-[var(--warning-soft)] text-[var(--warning)]',
        amberDark: 'border-[var(--amber-border)] bg-[var(--amber-soft-dark)] text-[var(--amber)]',
        pending: 'border-[var(--border)] bg-[var(--surface)] text-[var(--ink-muted)]',
        danger: 'border-[var(--danger-border)] bg-[var(--danger-soft)] text-[var(--danger)]',
        teal: 'border-[var(--teal-border)] bg-[var(--teal-soft)] text-[var(--teal)]',
        spruce: 'border-[var(--spruce-border)] bg-[var(--spruce-850)] text-[var(--ink-on-dark-muted)]',
      },
    },
    defaultVariants: {
      tone: 'neutral',
    },
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, tone, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ tone }), className)} {...props} />;
}
