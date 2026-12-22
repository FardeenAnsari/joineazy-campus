/**
 * Split architectural Login / Register page.
 * Left pane: expressive Deep Spruce Obsidian (#0C1110) with live Animate UI TopographyBackground,
 * grid patterns, and survey contours. Right pane: crisp elevated white auth card.
 */
import * as React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'motion/react';
import { ArrowRight, CheckCircle2, Layers, ShieldCheck, Users } from 'lucide-react';
import { toast } from 'sonner';
import { AuthTopographyCanvas, CampusMark } from '@/components/backgrounds/CartographyLayers';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/input';
import { apiRequest, ApiError } from '@/lib/api';
import { useAuthStore } from '@/store/authStore';
import { EASE_OUT } from '@/components/motion/MotionPrimitives';
import type { User } from '@/types';

const DEMO_ACCOUNTS = [
  {
    label: 'Professor',
    name: 'Dr. Vikram Mehta',
    email: 'prof.mehta@joineazy.edu',
    pass: 'CampusAdmin!26',
    note: 'Admin analytics',
  },
  {
    label: 'Student',
    name: 'Aarav Sharma',
    email: 'aarav.sharma@joineazy.edu',
    pass: 'StudentPass!26',
    note: 'Meridian leader',
  },
  {
    label: 'Invited',
    name: 'Rohan Verma',
    email: 'rohan.verma@joineazy.edu',
    pass: 'StudentPass!26',
    note: 'Pending invite',
  },
];

export function AuthPage({ mode }: { mode: 'login' | 'register' }) {
  const navigate = useNavigate();
  const setSession = useAuthStore((s) => s.setSession);

  const [fullName, setFullName] = React.useState('');
  const [studentId, setStudentId] = React.useState('');
  const [email, setEmail] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [error, setError] = React.useState('');
  const [submitting, setSubmitting] = React.useState(false);

  React.useEffect(() => {
    setError('');
  }, [mode]);

  function fillDemo(account: (typeof DEMO_ACCOUNTS)[number]) {
    setEmail(account.email);
    setPassword(account.pass);
    setError('');
    if (mode === 'register') {
      navigate('/login');
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSubmitting(true);

    try {
      if (mode === 'login') {
        const res = await apiRequest<{ token: string; user: User }>('/auth/login', {
          method: 'POST',
          bodyJson: { email, password },
        });
        setSession(res.token, res.user);
        toast.success(`Welcome back, ${res.user.fullName}`);
        navigate(res.user.role === 'admin' ? '/admin' : '/assignments', { replace: true });
      } else {
        const res = await apiRequest<{ token: string; user: User }>('/auth/register', {
          method: 'POST',
          bodyJson: {
            fullName,
            email,
            password,
            ...(studentId.trim() ? { studentId: studentId.trim() } : {}),
          },
        });
        setSession(res.token, res.user);
        toast.success('Student account created');
        navigate('/assignments', { replace: true });
      }
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('Unable to complete request. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="relative flex min-h-[100dvh] w-full flex-col lg:flex-row bg-[var(--spruce-950)]">
      {/* Expressive animated topographic background spans the entire auth shell. */}
      <AuthTopographyCanvas />

      {/* Left architectural introduction */}
      <section className="relative z-10 flex flex-1 flex-col justify-between p-6 sm:p-10 lg:p-14 text-[var(--ink-on-dark)]">
        <div className="flex items-center gap-3">
          <CampusMark className="h-9 w-9" />
          <div>
            <p className="font-display text-base font-semibold tracking-[-0.015em] text-[var(--ink-on-dark)]">
              Joineazy Campus
            </p>
            <p className="text-[12.5px] text-[var(--ink-on-dark-subtle)]">
              Submission &amp; studio coordination
            </p>
          </div>
        </div>

        <motion.div
          initial={{ opacity: 0, transform: 'translateY(12px)' }}
          animate={{ opacity: 1, transform: 'translateY(0px)' }}
          transition={{ duration: 0.45, ease: EASE_OUT }}
          className="my-10 max-w-xl lg:my-0"
        >
          <h1 className="font-display text-[32px] font-semibold leading-[1.12] tracking-[-0.03em] text-[var(--ink-on-dark)] sm:text-[42px]">
            Coordinate student groups and verify every submission.
          </h1>
          <p className="mt-4 max-w-md text-[15px] leading-relaxed text-[var(--ink-on-dark-muted)]">
            Form project teams by email or student ID, open faculty OneDrive folders, and confirm hand-ins through a two-step check.
          </p>

          <dl className="mt-9 grid gap-4 sm:grid-cols-3 lg:max-w-lg">
            <div className="rounded-[var(--radius-lg)] border border-[var(--spruce-border)] bg-[var(--spruce-auth-card)] p-3.5">
              <dt className="flex items-center gap-2 text-[13px] font-medium text-[var(--ink-on-dark)]">
                <Users className="h-4 w-4 text-[var(--amber)]" aria-hidden="true" />
                Group invites
              </dt>
              <dd className="mt-1 text-[12.5px] text-[var(--ink-on-dark-muted)]">
                Email or student ID lookup with accept flow.
              </dd>
            </div>
            <div className="rounded-[var(--radius-lg)] border border-[var(--spruce-border)] bg-[var(--spruce-auth-card)] p-3.5">
              <dt className="flex items-center gap-2 text-[13px] font-medium text-[var(--ink-on-dark)]">
                <ShieldCheck className="h-4 w-4 text-[var(--success-dark)]" aria-hidden="true" />
                Two-step verify
              </dt>
              <dd className="mt-1 text-[12.5px] text-[var(--ink-on-dark-muted)]">
                Server rejects skipped confirmation steps.
              </dd>
            </div>
            <div className="rounded-[var(--radius-lg)] border border-[var(--spruce-border)] bg-[var(--spruce-auth-card)] p-3.5">
              <dt className="flex items-center gap-2 text-[13px] font-medium text-[var(--ink-on-dark)]">
                <Layers className="h-4 w-4 text-[var(--amber)]" aria-hidden="true" />
                Live analytics
              </dt>
              <dd className="mt-1 text-[12.5px] text-[var(--ink-on-dark-muted)]">
                Group-wise and student-wise faculty tracking.
              </dd>
            </div>
          </dl>
        </motion.div>

        <div className="hidden items-center gap-2 text-[12.5px] text-[var(--ink-on-dark-subtle)] lg:flex">
          <CheckCircle2 className="h-3.5 w-3.5 text-[var(--success-dark)]" aria-hidden="true" />
          <span>Interactive contour map responds to pointer movement and click ripples.</span>
        </div>
      </section>

      {/* Right clean elevated white card anchored against dark spruce terrain */}
      <section className="relative z-10 flex w-full items-center justify-center p-5 sm:p-10 lg:w-[46%] lg:p-12">
        <motion.div
          initial={{ opacity: 0, transform: 'translateY(14px)' }}
          animate={{ opacity: 1, transform: 'translateY(0px)' }}
          transition={{ duration: 0.36, ease: EASE_OUT }}
          className="w-full max-w-[432px] rounded-[var(--radius-xl)] border border-[var(--border-card-light)] bg-[var(--surface)] p-6 shadow-[var(--shadow-auth-card)] sm:p-8"
        >
          {/* Mode switcher */}
          <div className="mb-6 flex rounded-[var(--radius-md)] bg-[var(--surface-subtle)] p-1">
            <Link
              to="/login"
              className={`flex-1 rounded-[var(--radius-sm)] py-2 text-center text-[13.5px] font-medium transition-colors ${
                mode === 'login'
                  ? 'bg-[var(--surface)] text-[var(--ink)] shadow-xs'
                  : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
              }`}
            >
              Sign in
            </Link>
            <Link
              to="/register"
              className={`flex-1 rounded-[var(--radius-sm)] py-2 text-center text-[13.5px] font-medium transition-colors ${
                mode === 'register'
                  ? 'bg-[var(--surface)] text-[var(--ink)] shadow-xs'
                  : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
              }`}
            >
              Create account
            </Link>
          </div>

          <h2 className="font-display text-2xl font-semibold tracking-[-0.025em] text-[var(--ink)]">
            {mode === 'login' ? 'Sign in to your workspace' : 'Register as a student'}
          </h2>
          <p className="mt-1.5 text-[14px] text-[var(--ink-muted)]">
            {mode === 'login'
              ? 'Use your campus email and password, or choose a demo profile below.'
              : 'New accounts join as students. Leave Student ID blank to auto-assign one.'}
          </p>

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            {mode === 'register' ? (
              <>
                <Field label="Full name" htmlFor="full-name">
                  <Input
                    id="full-name"
                    autoComplete="name"
                    required
                    minLength={2}
                    placeholder="e.g. Fardeen Ansari"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                  />
                </Field>
                <Field
                  label="Student ID (optional)"
                  htmlFor="student-id"
                  hint="Peers can invite you using this ID or your email."
                >
                  <Input
                    id="student-id"
                    autoCapitalize="characters"
                    placeholder="e.g. CS2026-042"
                    value={studentId}
                    onChange={(e) => setStudentId(e.target.value)}
                  />
                </Field>
              </>
            ) : null}

            <Field label="Campus email" htmlFor="email">
              <Input
                id="email"
                type="email"
                autoComplete="email"
                autoCapitalize="none"
                required
                placeholder="name@joineazy.edu"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </Field>

            <Field label="Password" htmlFor="password">
              <Input
                id="password"
                type="password"
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                required
                minLength={mode === 'register' ? 8 : 1}
                placeholder={mode === 'register' ? 'Minimum 8 characters' : 'Enter your password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </Field>

            {error ? (
              <div
                role="alert"
                className="rounded-[var(--radius-md)] border border-[var(--danger-border)] bg-[var(--danger-soft)] px-3.5 py-2.5 text-[13px] text-[var(--danger)]"
              >
                {error}
              </div>
            ) : null}

            <Button type="submit" variant="primary" size="lg" loading={submitting} className="w-full">
              {mode === 'login' ? 'Sign in' : 'Create student account'}
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Button>
          </form>

          {/* Quick-fill seeded accounts for reviewers */}
          <div className="mt-6 border-t border-[var(--border)] pt-5">
            <p className="text-[12.5px] font-medium text-[var(--ink-muted)]">
              Quick-fill seeded demo accounts
            </p>
            <div className="mt-2.5 grid grid-cols-3 gap-2">
              {DEMO_ACCOUNTS.map((acct) => (
                <button
                  key={acct.email}
                  type="button"
                  onClick={() => fillDemo(acct)}
                  className="press-scale rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--canvas)] px-2.5 py-2 text-left hover:border-[var(--amber-border)] hover:bg-[var(--amber-soft)] cursor-pointer"
                >
                  <div className="text-[12.5px] font-semibold text-[var(--ink)]">{acct.label}</div>
                  <div className="mt-0.5 truncate text-[11px] text-[var(--ink-muted)]">{acct.note}</div>
                </button>
              ))}
            </div>
          </div>
        </motion.div>
      </section>
    </div>
  );
}
