/**
 * Accessible form controls (Input, Textarea, Select, Field wrapper) with light and dark surface modes.
 */
import * as React from 'react';
import { cn } from '@/lib/utils';

const baseControl =
  'w-full rounded-[var(--radius-md)] border px-3 text-sm transition-[border-color,background-color] duration-150 disabled:cursor-not-allowed disabled:opacity-55';

const lightControl =
  'bg-[var(--surface)] text-[var(--ink)] border-[var(--border)] placeholder:text-[var(--ink-subtle)] hover:border-[var(--border-strong)] focus:border-[var(--amber)] focus:outline-none';

const darkControl =
  'bg-[var(--spruce-900)] text-[var(--ink-on-dark)] border-[var(--spruce-border-strong)] placeholder:text-[var(--ink-on-dark-subtle)] hover:border-[rgba(138,155,145,0.48)] focus:border-[var(--amber)] focus:outline-none';

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  surface?: 'light' | 'dark';
  hasError?: boolean;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, surface = 'light', hasError, ...props }, ref) => (
    <input
      ref={ref}
      aria-invalid={hasError || undefined}
      className={cn(
        baseControl,
        'h-10',
        surface === 'dark' ? darkControl : lightControl,
        hasError && 'border-[var(--danger)] focus:border-[var(--danger)]',
        className
      )}
      {...props}
    />
  )
);
Input.displayName = 'Input';

export interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  surface?: 'light' | 'dark';
  hasError?: boolean;
}

export const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ className, surface = 'light', hasError, ...props }, ref) => (
    <textarea
      ref={ref}
      aria-invalid={hasError || undefined}
      className={cn(
        baseControl,
        'min-h-[96px] py-2.5 leading-relaxed resize-y',
        surface === 'dark' ? darkControl : lightControl,
        hasError && 'border-[var(--danger)] focus:border-[var(--danger)]',
        className
      )}
      {...props}
    />
  )
);
Textarea.displayName = 'Textarea';

export interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  surface?: 'light' | 'dark';
}

export const Select = React.forwardRef<HTMLSelectElement, SelectProps>(
  ({ className, surface = 'light', children, ...props }, ref) => (
    <select
      ref={ref}
      className={cn(
        baseControl,
        'h-9 pr-8 cursor-pointer',
        surface === 'dark' ? darkControl : lightControl,
        className
      )}
      {...props}
    >
      {children}
    </select>
  )
);
Select.displayName = 'Select';

export function Field({
  label,
  htmlFor,
  error,
  hint,
  dark = false,
  children,
}: {
  label: string;
  htmlFor?: string;
  error?: string;
  hint?: string;
  dark?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label
        htmlFor={htmlFor}
        className={cn(
          'text-[13px] font-medium',
          dark ? 'text-[var(--ink-on-dark-muted)]' : 'text-[var(--ink)]'
        )}
      >
        {label}
      </label>
      {children}
      {error ? (
        <p role="alert" className={cn('text-[12.5px]', dark ? 'text-[var(--danger-dark)]' : 'text-[var(--danger)]')}>
          {error}
        </p>
      ) : hint ? (
        <p className={cn('text-[12.5px]', dark ? 'text-[var(--ink-on-dark-subtle)]' : 'text-[var(--ink-muted)]')}>
          {hint}
        </p>
      ) : null}
    </div>
  );
}
