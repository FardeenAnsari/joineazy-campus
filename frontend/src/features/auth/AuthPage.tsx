/**
 * Split architectural Login / Register page.
 * Signature Moment #6 (Living auth screen): the lazy-loaded contour map speeds up while
 * a request is pending, valid inputs draw an emerald underline, and errors trigger one short
 * interruptible nudge. Seeded quick-fill buttons are gated behind VITE_SHOW_DEMO_LOGIN.
 */
import * as React from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowDown, ArrowRight, CheckCircle2, ExternalLink, Layers, PlayCircle, ShieldCheck, Users } from 'lucide-react';
import { toast } from 'sonner';
import { CampusMark, DarkPanelContours } from '@/components/backgrounds/CartographyLayers';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/input';
import { apiRequest, ApiError } from '@/lib/api';
import { useAuthStore } from '@/store/authStore';
import { cn } from '@/lib/utils';
import type { AuthResponse } from '@/types';

const AuthTopographyCanvas = React.lazy(
  () => import('@/components/backgrounds/AuthTopographyCanvas')
);

const SHOW_DEMO_LOGIN = import.meta.env.VITE_SHOW_DEMO_LOGIN === 'true';

const DEMO_ACCOUNTS = [
  {
    label: 'Professor',
    email: 'prof.mehta@joineazy.edu',
    pass: 'CampusAdmin!26',
    note: 'CS401 & CS408',
  },
  {
    label: 'Leader',
    email: 'aarav.sharma@joineazy.edu',
    pass: 'StudentPass!26',
    note: '3 courses',
  },
  {
    label: 'Student',
    email: 'priya.nair@joineazy.edu',
    pass: 'StudentPass!26',
    note: 'Mixed roles',
  },
];

const FULL_DEMO_URL = 'https://drive.google.com/file/d/1STmisUPGrRMZDeYzMdrtoSvol7G0-6tM/view?usp=sharing';
const GITHUB_URL = 'https://github.com/FardeenAnsari/joineazy-campus';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type FieldKey = 'fullName' | 'studentId' | 'email' | 'password';

function validateField(key: FieldKey, value: string, mode: 'login' | 'register'): string {
  const trimmed = value.trim();
  if (key === 'fullName' && mode === 'register') {
    if (!trimmed) return 'Enter your full name.';
    if (trimmed.length < 2) return 'Name must be at least 2 characters.';
  }
  if (key === 'studentId' && mode === 'register' && trimmed) {
    if (trimmed.length < 3 || trimmed.length > 32) {
      return 'Student ID must be 3 to 32 characters.';
    }
  }
  if (key === 'email') {
    if (!trimmed) return 'Enter your campus email.';
    if (!EMAIL_RE.test(trimmed)) return 'Enter a valid email address.';
  }
  if (key === 'password') {
    if (!value) return 'Enter your password.';
    if (mode === 'register' && value.length < 8) {
      return 'Password must be at least 8 characters.';
    }
  }
  return '';
}

function ValidUnderline({ visible }: { visible: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'pointer-events-none block h-[2px] w-full origin-left rounded-full bg-[var(--success)] transition-transform duration-180 ease-[var(--ease-out)]',
        visible ? 'scale-x-100' : 'scale-x-0'
      )}
    />
  );
}

export function AuthPage({ mode }: { mode: 'login' | 'register' }) {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const setSession = useAuthStore((s) => s.setSession);
  const consumeReturnPath = useAuthStore((s) => s.consumeReturnPath);

  const [fullName, setFullName] = React.useState('');
  const [studentId, setStudentId] = React.useState('');
  const [email, setEmail] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [touched, setTouched] = React.useState<Partial<Record<FieldKey, boolean>>>({});
  const [fieldErrors, setFieldErrors] = React.useState<Partial<Record<FieldKey, string>>>({});
  const [formError, setFormError] = React.useState('');
  const [nudgeKey, setNudgeKey] = React.useState(0);
  const [submitting, setSubmitting] = React.useState(false);

  const shouldReduceMotion = React.useMemo(
    () =>
      typeof window !== 'undefined' &&
      Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches),
    []
  );

  React.useEffect(() => {
    setFormError('');
    setFieldErrors({});
    setTouched({});
  }, [mode]);

  // Silent warm-up ping wakes serverless API + Postgres while the user enters credentials.
  React.useEffect(() => {
    const apiBase = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') || '/api';
    fetch(`${apiBase}/health`, { method: 'GET', keepalive: true }).catch(() => {});
  }, []);

  function getValue(key: FieldKey): string {
    if (key === 'fullName') return fullName;
    if (key === 'studentId') return studentId;
    if (key === 'email') return email;
    return password;
  }

  function handleBlur(key: FieldKey) {
    setTouched((prev) => ({ ...prev, [key]: true }));
    setFieldErrors((prev) => ({ ...prev, [key]: validateField(key, getValue(key), mode) }));
  }

  function handleChange(key: FieldKey, value: string) {
    if (key === 'fullName') setFullName(value);
    if (key === 'studentId') setStudentId(value);
    if (key === 'email') setEmail(value);
    if (key === 'password') setPassword(value);
    if (touched[key]) {
      setFieldErrors((prev) => ({ ...prev, [key]: validateField(key, value, mode) }));
    }
    if (formError) setFormError('');
  }

  function isFieldValid(key: FieldKey): boolean {
    const val = getValue(key);
    if (key === 'studentId' && !val.trim()) return false;
    return Boolean(touched[key] && val && !validateField(key, val, mode));
  }

  function fillDemo(account: (typeof DEMO_ACCOUNTS)[number]) {
    setEmail(account.email);
    setPassword(account.pass);
    setTouched({ email: true, password: true });
    setFieldErrors({});
    setFormError('');
    if (mode === 'register') navigate('/login');
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const keys: FieldKey[] =
      mode === 'register' ? ['fullName', 'studentId', 'email', 'password'] : ['email', 'password'];
    const nextErrors: Partial<Record<FieldKey, string>> = {};
    const nextTouched: Partial<Record<FieldKey, boolean>> = {};
    for (const k of keys) {
      nextTouched[k] = true;
      const err = validateField(k, getValue(k), mode);
      if (err) nextErrors[k] = err;
    }
    setTouched(nextTouched);
    setFieldErrors(nextErrors);

    if (Object.keys(nextErrors).length > 0) {
      setNudgeKey((k) => k + 1);
      return;
    }

    setFormError('');
    setSubmitting(true);

    try {
      const res =
        mode === 'login'
          ? await apiRequest<AuthResponse>('/auth/login', {
              method: 'POST',
              bodyJson: { email: email.trim(), password },
            })
          : await apiRequest<AuthResponse>('/auth/register', {
              method: 'POST',
              bodyJson: {
                fullName: fullName.trim(),
                email: email.trim(),
                password,
                ...(studentId.trim() ? { studentId: studentId.trim() } : {}),
              },
            });

      setSession(res.token, res.user, res.redirectTo);
      toast.success(
        mode === 'login' ? `Welcome back, ${res.user.fullName}` : 'Student account created'
      );

      // Follow return path only when it stays inside the server-authorized role space.
      const nextParam = searchParams.get('next') || consumeReturnPath();
      const target =
        nextParam && nextParam.startsWith(res.redirectTo) && !nextParam.startsWith('//')
          ? nextParam
          : res.redirectTo;
      navigate(target, { replace: true });
    } catch (err) {
      setNudgeKey((k) => k + 1);
      if (err instanceof ApiError) {
        if (err.code === 'EMAIL_IN_USE') {
          setFieldErrors((prev) => ({ ...prev, email: err.message }));
        } else if (err.code === 'STUDENT_ID_IN_USE') {
          setFieldErrors((prev) => ({ ...prev, studentId: err.message }));
        }
        setFormError(err.message);
      } else {
        setFormError('Unable to reach the server. Check your connection and try again.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div id="top" className="min-h-[100dvh] w-full bg-[var(--spruce-950)]">
      <div className="relative flex min-h-[100dvh] w-full flex-col bg-[var(--spruce-950)] lg:flex-row">
        <React.Suspense
          fallback={
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-[var(--spruce-950)]"
            />
          }
        >
          <AuthTopographyCanvas speed={submitting ? 0.78 : 0.2} />
        </React.Suspense>

        {/* Left architectural introduction */}
        <section className="relative z-10 flex flex-1 flex-col justify-between p-6 text-[var(--ink-on-dark)] sm:p-10 lg:p-14">
          <div className="flex items-center gap-3">
            <CampusMark className="h-9 w-9" />
            <div>
              <p className="font-display-sm text-[17px] font-medium text-[var(--ink-on-dark)]">
                Joineazy Campus
              </p>
              <p className="font-code text-[10.5px] tracking-[0.06em] text-[var(--ink-on-dark-subtle)]">
                TERRAIN ATLAS · ACADEMIC PORTAL
              </p>
            </div>
          </div>

          <div className="my-10 max-w-xl page-unfold lg:my-0">
            <h1 className="font-display text-[clamp(2.2rem,4.4vw,3.45rem)] font-medium leading-[1.06] text-[var(--ink-on-dark)]">
              Map every course. Verify every submission.
            </h1>
            <p className="mt-5 max-w-md text-[15.5px] leading-relaxed text-[var(--ink-on-dark-muted)]">
              Enrol across courses, form one team per course, upload to OneDrive, and let the group leader acknowledge once for everyone.
            </p>

            <dl className="mt-10 grid gap-5 border-t border-[var(--spruce-border)] pt-6 sm:grid-cols-3 lg:max-w-lg">
              <div>
                <dt className="flex items-center gap-1.5 font-code text-[11px] font-medium text-[var(--amber)]">
                  <Users className="h-3.5 w-3.5" aria-hidden="true" />
                  01 · TEAMS
                </dt>
                <dd className="mt-1.5 text-[13px] leading-snug text-[var(--ink-on-dark-muted)]">
                  One active group per student per course.
                </dd>
              </div>
              <div>
                <dt className="flex items-center gap-1.5 font-code text-[11px] font-medium text-[var(--success-dark)]">
                  <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  02 · LEADER
                </dt>
                <dd className="mt-1.5 text-[13px] leading-snug text-[var(--ink-on-dark-muted)]">
                  One acknowledgement shared across the team.
                </dd>
              </div>
              <div>
                <dt className="flex items-center gap-1.5 font-code text-[11px] font-medium text-[var(--amber)]">
                  <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                  03 · LEDGER
                </dt>
                <dd className="mt-1.5 text-[13px] leading-snug text-[var(--ink-on-dark-muted)]">
                  Filter pending, submitted, ack, and overdue.
                </dd>
              </div>
            </dl>
          </div>

          <div className="hidden items-center justify-between gap-4 text-[12.5px] text-[var(--ink-on-dark-subtle)] lg:flex">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-3.5 w-3.5 text-[var(--success-dark)]" aria-hidden="true" />
              <span aria-live="polite">
                {submitting
                  ? 'Signing you in — contour terrain accelerating.'
                  : 'Interactive contour map responds to pointer movement and click ripples.'}
              </span>
            </div>
            <a
              href="#about"
              className="inline-flex shrink-0 items-center gap-1.5 font-medium text-[var(--ink-on-dark-muted)] transition-colors hover:text-[var(--amber)]"
            >
              About &amp; demo
              <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          </div>
        </section>

        {/* Right elevated auth card */}
        <section className="relative z-10 flex w-full items-center justify-center p-5 sm:p-10 lg:w-[46%] lg:p-12">
          <div
            key={nudgeKey}
            className={cn(
              'w-full max-w-[432px] rounded-[var(--radius-xl)] border border-[var(--border-card-light)] bg-[var(--surface)] p-6 shadow-[var(--shadow-auth-card)] sm:p-8',
              nudgeKey > 0 && 'auth-nudge'
            )}
          >
            <div className="mb-6 flex rounded-[var(--radius-md)] bg-[var(--surface-subtle)] p-1">
              <Link
                to="/login"
                className={cn(
                  'flex min-h-[38px] flex-1 items-center justify-center rounded-[var(--radius-sm)] text-[13.5px] font-medium transition-colors',
                  mode === 'login'
                    ? 'bg-[var(--surface)] text-[var(--ink)] shadow-xs'
                    : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
                )}
              >
                Sign in
              </Link>
              <Link
                to="/register"
                className={cn(
                  'flex min-h-[38px] flex-1 items-center justify-center rounded-[var(--radius-sm)] text-[13.5px] font-medium transition-colors',
                  mode === 'register'
                    ? 'bg-[var(--surface)] text-[var(--ink)] shadow-xs'
                    : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
                )}
              >
                Create account
              </Link>
            </div>

            <h2 className="font-display-sm text-[26px] font-medium leading-[1.15] text-[var(--ink)]">
              {mode === 'login' ? 'Sign in to your workspace' : 'Register as a student'}
            </h2>
            <p className="mt-1.5 text-[14px] text-[var(--ink-muted)]">
              {mode === 'login'
                ? 'Use your campus email and password to open your courses.'
                : 'New accounts join as students. Leave Student ID blank to auto-assign one.'}
            </p>

            <form onSubmit={handleSubmit} noValidate className="mt-6 space-y-4">
              {mode === 'register' ? (
                <>
                  <Field label="Full name" htmlFor="full-name" error={fieldErrors.fullName}>
                    <Input
                      id="full-name"
                      autoComplete="name"
                      hasError={Boolean(fieldErrors.fullName)}
                      placeholder="e.g. Fardeen Ansari"
                      value={fullName}
                      onBlur={() => handleBlur('fullName')}
                      onChange={(e) => handleChange('fullName', e.target.value)}
                    />
                    <ValidUnderline visible={isFieldValid('fullName')} />
                  </Field>
                  <Field
                    label="Student ID (optional)"
                    htmlFor="student-id"
                    error={fieldErrors.studentId}
                    hint="Peers invite you using this ID or your email."
                  >
                    <Input
                      id="student-id"
                      autoCapitalize="characters"
                      hasError={Boolean(fieldErrors.studentId)}
                      placeholder="e.g. CS2026-042"
                      value={studentId}
                      onBlur={() => handleBlur('studentId')}
                      onChange={(e) => handleChange('studentId', e.target.value)}
                    />
                    <ValidUnderline visible={isFieldValid('studentId')} />
                  </Field>
                </>
              ) : null}

              <Field label="Campus email" htmlFor="email" error={fieldErrors.email}>
                <Input
                  id="email"
                  type="email"
                  autoComplete="email"
                  autoCapitalize="none"
                  hasError={Boolean(fieldErrors.email)}
                  placeholder="name@joineazy.edu"
                  value={email}
                  onBlur={() => handleBlur('email')}
                  onChange={(e) => handleChange('email', e.target.value)}
                />
                <ValidUnderline visible={isFieldValid('email')} />
              </Field>

              <Field label="Password" htmlFor="password" error={fieldErrors.password}>
                <Input
                  id="password"
                  type="password"
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  hasError={Boolean(fieldErrors.password)}
                  placeholder={mode === 'register' ? 'Minimum 8 characters' : 'Enter your password'}
                  value={password}
                  onBlur={() => handleBlur('password')}
                  onChange={(e) => handleChange('password', e.target.value)}
                />
                <ValidUnderline visible={isFieldValid('password')} />
              </Field>

              {formError ? (
                <div
                  role="alert"
                  className="rounded-[var(--radius-md)] border border-[var(--danger-border)] bg-[var(--danger-soft)] px-3.5 py-2.5 text-[13px] text-[var(--danger)]"
                >
                  {formError}
                </div>
              ) : null}

              <Button type="submit" variant="primary" size="lg" loading={submitting} className="w-full">
                {submitting
                  ? mode === 'login'
                    ? 'Signing in…'
                    : 'Creating account…'
                  : mode === 'login'
                    ? 'Sign in'
                    : 'Create student account'}
                {submitting ? null : <ArrowRight className="h-4 w-4" aria-hidden="true" />}
              </Button>
            </form>

            {SHOW_DEMO_LOGIN ? (
              <div className="mt-6 border-t border-[var(--border)] pt-5">
                <p className="text-[12.5px] font-medium text-[var(--ink-muted)]">
                  Quick-fill demo accounts
                </p>
                <div className="mt-2.5 grid grid-cols-3 gap-2">
                  {DEMO_ACCOUNTS.map((acct) => (
                    <button
                      key={acct.email}
                      type="button"
                      onClick={() => fillDemo(acct)}
                      className="press-scale min-h-[48px] cursor-pointer rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--canvas)] px-2.5 py-2 text-left hover:border-[var(--amber-border)] hover:bg-[var(--amber-soft)]"
                    >
                      <div className="text-[12.5px] font-semibold text-[var(--ink)]">{acct.label}</div>
                      <div className="mt-0.5 truncate text-[11px] text-[var(--ink-muted)]">{acct.note}</div>
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        </section>
      </div>

      {/* Footer About section showcasing demo previews */}
      <footer
        id="about"
        className="relative overflow-hidden border-t border-[var(--spruce-border)] bg-[var(--spruce-900)] px-6 py-14 text-[var(--ink-on-dark)] sm:px-10 lg:px-14 lg:py-16"
      >
        <DarkPanelContours />
        <div className="relative z-10 mx-auto max-w-6xl">
          <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
            <div className="max-w-2xl">
              <p className="font-code text-[11.5px] font-semibold uppercase tracking-[0.14em] text-[var(--amber)]">
                About
              </p>
              <h2 className="mt-2 font-display text-[26px] font-semibold tracking-[-0.025em] text-[var(--ink-on-dark)] sm:text-[32px]">
                About Joineazy Campus
              </h2>
              <p className="mt-2.5 text-[14.5px] leading-relaxed text-[var(--ink-on-dark-muted)]">
                Built with React 19, TypeScript, Tailwind CSS v4, Express, and PostgreSQL. Version A enforces course-scoped groups, a single shared submissions table, and leader-only group acknowledgement on the server.
              </p>
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-3">
              <a
                href={FULL_DEMO_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="press-scale inline-flex h-10 items-center gap-2 rounded-[var(--radius-md)] border border-[var(--amber-border)] bg-[var(--amber-soft-dark)] px-4 text-[13.5px] font-semibold text-[var(--amber)] transition-colors hover:bg-[var(--amber)] hover:text-[var(--spruce-950)]"
              >
                <PlayCircle className="h-4 w-4" aria-hidden="true" />
                Round 1 demo video
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
              <a
                href={GITHUB_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="press-scale inline-flex h-10 items-center gap-2 rounded-[var(--radius-md)] border border-[var(--spruce-border-strong)] bg-[var(--spruce-850)] px-4 text-[13.5px] font-medium text-[var(--ink-on-dark)] transition-colors hover:border-[var(--ink-on-dark-muted)]"
              >
                GitHub repo
                <ExternalLink className="h-3.5 w-3.5 text-[var(--ink-on-dark-subtle)]" aria-hidden="true" />
              </a>
            </div>
          </div>

          <div className="mt-10 grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_248px]">
            <figure className="overflow-hidden rounded-[var(--radius-xl)] border border-[var(--spruce-border-strong)] bg-[var(--spruce-950)] shadow-[var(--shadow-dark-panel)]">
              <video
                src="/demo/demo.mp4"
                poster="/og-image.png"
                autoPlay={!shouldReduceMotion}
                loop
                muted
                playsInline
                controls
                preload="metadata"
                aria-label="Joineazy Campus desktop walkthrough video"
                className="block aspect-video w-full bg-[var(--spruce-950)] object-cover"
              />
              <figcaption className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--spruce-border)] px-4 py-3 text-[12.5px] text-[var(--ink-on-dark-muted)]">
                <span className="font-medium text-[var(--ink-on-dark)]">Desktop walkthrough</span>
                <span>Login, group workflow, professor tracking &amp; overview chart</span>
              </figcaption>
            </figure>

            <figure className="mx-auto w-full max-w-[248px] overflow-hidden rounded-[24px] border border-[var(--spruce-border-strong)] bg-[var(--spruce-950)] shadow-[var(--shadow-dark-panel)]">
              <video
                src="/demo/demo-mobile.mp4"
                autoPlay={!shouldReduceMotion}
                loop
                muted
                playsInline
                controls
                preload="metadata"
                aria-label="Joineazy Campus mobile walkthrough video"
                className="block aspect-[390/844] w-full bg-[var(--spruce-950)] object-cover"
              />
              <figcaption className="border-t border-[var(--spruce-border)] px-3.5 py-2.5 text-center text-[12px] text-[var(--ink-on-dark-muted)]">
                <span className="font-medium text-[var(--ink-on-dark)]">Mobile flow</span> · 390&times;844
              </figcaption>
            </figure>
          </div>
        </div>
      </footer>
    </div>
  );
}
