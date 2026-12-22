/**
 * Animated accessible Dialog built on Animate UI's Radix UI primitives.
 * Enforces centered origin, scale(0.96 -> 1) entrance, keyboard focus trapping, and clean ESC exit.
 */
import * as React from 'react';
import {
  Root as DialogRoot,
  DialogTrigger,
  DialogPortal,
  DialogOverlay,
  DialogContent as AnimatedDialogContent,
  DialogTitle as AnimatedDialogTitle,
  DialogDescription as AnimatedDialogDescription,
  DialogClose,
} from '@animate-ui/react/primitives/radix-ui/dialog';
import { X } from 'lucide-react';
import { EASE_OUT } from '@/components/motion/MotionPrimitives';
import { cn } from '@/lib/utils';

export const Dialog = DialogRoot;
export { DialogTrigger, DialogClose };

export function DialogContent({
  className,
  children,
  showClose = true,
  ...props
}: React.ComponentProps<typeof AnimatedDialogContent> & { showClose?: boolean }) {
  return (
    <DialogPortal>
      <DialogOverlay className="fixed inset-0 z-[var(--z-backdrop)] bg-[var(--spruce-scrim)] backdrop-blur-[3px]" />
      <AnimatedDialogContent
        from="top"
        transition={{ duration: 0.24, ease: EASE_OUT }}
        exitTransition={{ duration: 0.16, ease: EASE_OUT }}
        className={cn(
          'fixed left-1/2 top-1/2 z-[var(--z-modal)] w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2',
          'max-h-[calc(100dvh-2.5rem)] overflow-y-auto scroll-subtle',
          'rounded-[var(--radius-xl)] border border-[var(--border)] bg-[var(--surface)] p-6 text-[var(--ink)] shadow-[var(--shadow-raised)]',
          'focus:outline-none',
          className
        )}
        {...props}
      >
        {children}
        {showClose ? (
          <DialogClose
            aria-label="Close dialog"
            className="press-scale absolute right-4 top-4 inline-flex h-8 w-8 items-center justify-center rounded-[var(--radius-md)] text-[var(--ink-muted)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)] cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </DialogClose>
        ) : null}
      </AnimatedDialogContent>
    </DialogPortal>
  );
}

export function DialogHeader({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('flex flex-col gap-1.5 pr-8', className)} {...props} />;
}

export function DialogTitle({
  className,
  ...props
}: React.ComponentProps<typeof AnimatedDialogTitle>) {
  return (
    <AnimatedDialogTitle
      className={cn('font-display text-xl font-semibold tracking-[-0.02em] text-[var(--ink)]', className)}
      {...props}
    />
  );
}

export function DialogDescription({
  className,
  ...props
}: React.ComponentProps<typeof AnimatedDialogDescription>) {
  return (
    <AnimatedDialogDescription
      className={cn('text-sm leading-relaxed text-[var(--ink-muted)]', className)}
      {...props}
    />
  );
}
