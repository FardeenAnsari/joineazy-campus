/**
 * Accessible Button primitive built with cva variants and tactile press feedback.
 * Supports all interactive states: default, hover, focus-visible, active, disabled, and loading.
 */
import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';

const buttonVariants = cva(
  'press-scale inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-[var(--radius-md)] text-sm font-medium disabled:pointer-events-none disabled:opacity-50 cursor-pointer',
  {
    variants: {
      variant: {
        primary:
          'bg-[var(--spruce-900)] text-[var(--ink-on-dark)] border border-[var(--spruce-850)] hover:bg-[var(--spruce-850)]',
        amber:
          'bg-[var(--amber)] text-[var(--spruce-950)] font-semibold border border-[var(--spruce-border)] hover:bg-[var(--amber-hover)]',
        secondary:
          'bg-[var(--surface)] text-[var(--ink)] border border-[var(--border)] hover:bg-[var(--surface-hover)] hover:border-[var(--border-strong)]',
        subtle:
          'bg-[var(--surface-subtle)] text-[var(--ink)] border border-transparent hover:bg-[var(--surface-subtle-hover)]',
        ghost:
          'bg-transparent text-[var(--ink-muted)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]',
        ghostDark:
          'bg-transparent text-[var(--ink-on-dark-muted)] hover:bg-[var(--spruce-850)] hover:text-[var(--ink-on-dark)]',
        danger:
          'bg-[var(--danger-soft)] text-[var(--danger)] border border-[var(--danger-border)] hover:bg-[var(--danger)] hover:text-white',
      },
      size: {
        sm: 'h-8 px-3 text-[13px]',
        md: 'h-9 px-3.5 text-sm',
        lg: 'h-11 px-5 text-sm',
        icon: 'h-9 w-9 p-0',
      },
    },
    defaultVariants: {
      variant: 'primary',
      size: 'md',
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  loading?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, loading = false, disabled, children, type = 'button', ...props }, ref) => (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    >
      {loading ? <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" /> : null}
      {children}
    </button>
  )
);
Button.displayName = 'Button';
