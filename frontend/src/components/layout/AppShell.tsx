/**
 * Application shell implementing the Hybrid Dark + Light identity:
 * Deep Spruce Obsidian (#0C1110) sidebar with amber active states paired with
 * a warm off-white (#F3F5F2) workspace and accessible mobile drawer navigation.
 */
import * as React from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  Root as DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuPortal,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from '@animate-ui/react/primitives/radix-ui/dropdown-menu';
import {
  BarChart3,
  BookOpenCheck,
  ClipboardCheck,
  LayoutDashboard,
  LogOut,
  Menu,
  TrendingUp,
  Users,
  X,
} from 'lucide-react';
import { useAuthStore } from '@/store/authStore';
import { CampusMark } from '@/components/backgrounds/CartographyLayers';
import { Avatar } from '@/components/ui/avatar';
import { cn } from '@/lib/utils';
import type { User } from '@/types';

interface NavItem {
  to: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  end?: boolean;
  badge?: number;
}

/** Accessible profile dropdown showing user identity/ID and a Sign out action. */
function ProfileMenu({ user, onLogout }: { user: User; onLogout: () => void }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={`Open profile menu for ${user.fullName}`}
          className="press-scale inline-flex shrink-0 items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--amber)] cursor-pointer"
        >
          <Avatar name={user.fullName} color={user.avatarColor} size="sm" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuPortal>
        <DropdownMenuContent
          align="end"
          sideOffset={8}
          className="z-[var(--z-dropdown)] min-w-[232px] max-w-[calc(100vw-2rem)] rounded-[var(--radius-lg)] border border-[var(--spruce-border-strong)] bg-[var(--spruce-900)] p-1.5 text-[var(--ink-on-dark)] shadow-[var(--shadow-dark-panel)] focus:outline-none"
        >
          <div className="px-2.5 py-2">
            <div className="truncate text-[13.5px] font-semibold text-[var(--ink-on-dark)]">
              {user.fullName}
            </div>
            <div className="mt-1 flex items-center gap-1.5 text-[12px] text-[var(--ink-on-dark-muted)]">
              <span>{user.role === 'admin' ? 'Admin ID:' : 'Student ID:'}</span>
              <span className="font-code text-[var(--amber)]">
                {user.studentId ?? user.id.slice(0, 8).toUpperCase()}
              </span>
            </div>
            <div className="mt-0.5 break-all text-[12px] text-[var(--ink-on-dark-subtle)]">
              {user.email}
            </div>
          </div>

          <DropdownMenuSeparator className="my-1 h-px bg-[var(--spruce-border)]" />

          <DropdownMenuItem
            onSelect={onLogout}
            className="flex cursor-pointer items-center gap-2 rounded-[var(--radius-md)] px-2.5 py-2 text-[13px] font-medium text-[var(--ink-on-dark-muted)] outline-none data-[highlighted]:bg-[var(--spruce-850)] data-[highlighted]:text-[var(--ink-on-dark)]"
          >
            <LogOut className="h-4 w-4 shrink-0 text-[var(--amber)]" aria-hidden="true" />
            Sign out
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenuPortal>
    </DropdownMenu>
  );
}

export function AppShell({ pendingInviteCount = 0 }: { pendingInviteCount?: number }) {
  const user = useAuthStore((s) => s.user);
  const clearSession = useAuthStore((s) => s.clearSession);
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = React.useState(false);

  const navItems: NavItem[] =
    user?.role === 'admin'
      ? [
          { to: '/professor', label: 'Courses', icon: LayoutDashboard, end: true },
          { to: '/professor/overview', label: 'Analytics', icon: BarChart3 },
          { to: '/professor/submissions', label: 'Submissions', icon: ClipboardCheck },
        ]
      : [
          { to: '/student', label: 'Courses', icon: BookOpenCheck, end: true },
          { to: '/student/groups', label: 'Groups', icon: Users, badge: pendingInviteCount },
          { to: '/student/progress', label: 'Progress', icon: TrendingUp },
        ];

  function handleLogout() {
    clearSession();
    navigate('/login', { replace: true });
  }

  const sidebarContent = (
    <div className="flex h-full flex-col bg-[var(--spruce-950)] text-[var(--ink-on-dark)]">
      {/* Brand header */}
      <div className="flex h-16 shrink-0 items-center justify-between border-b border-[var(--spruce-border)] px-5">
        <div className="flex min-w-0 items-center gap-2.5">
          <CampusMark />
          <div className="min-w-0">
            <div className="truncate font-display text-[15px] font-semibold tracking-[-0.015em] text-[var(--ink-on-dark)]">
              Joineazy Campus
            </div>
            <div className="truncate text-[12px] text-[var(--ink-on-dark-subtle)]">
              {user?.role === 'admin' ? 'Faculty desk' : 'Student studio'}
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          aria-label="Close navigation menu"
          className="inline-flex h-8 w-8 items-center justify-center rounded-[var(--radius-md)] text-[var(--ink-on-dark-muted)] hover:bg-[var(--spruce-850)] lg:hidden cursor-pointer"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      {/* Navigation links */}
      <nav aria-label="Primary" className="scroll-subtle flex-1 overflow-y-auto px-3 py-4">
        <ul className="space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <li key={item.to}>
                <NavLink
                  to={item.to}
                  end={item.end}
                  onClick={() => setMobileOpen(false)}
                  className={({ isActive }) =>
                    cn(
                      'press-scale group relative flex items-center justify-between rounded-[var(--radius-md)] px-3 py-2.5 text-[14px] font-medium transition-colors',
                      isActive
                        ? 'bg-[var(--spruce-850)] text-[var(--ink-on-dark)]'
                        : 'text-[var(--ink-on-dark-muted)] hover:bg-[var(--spruce-hover-soft)] hover:text-[var(--ink-on-dark)]'
                    )
                  }
                >
                  {({ isActive }) => (
                    <>
                      {isActive ? (
                        <span
                          aria-hidden="true"
                          className="absolute bottom-2 left-0 top-2 w-[3px] rounded-r-full bg-[var(--amber)]"
                        />
                      ) : null}
                      <span className="flex min-w-0 items-center gap-2.5">
                        <Icon
                          className={cn(
                            'h-[18px] w-[18px] shrink-0',
                            isActive ? 'text-[var(--amber)]' : 'text-[var(--sage)] group-hover:text-[var(--ink-on-dark-muted)]'
                          )}
                          aria-hidden="true"
                        />
                        <span className="truncate">{item.label}</span>
                      </span>
                      {item.badge && item.badge > 0 ? (
                        <span className="ml-2 inline-flex h-5 min-w-[20px] shrink-0 items-center justify-center rounded-full bg-[var(--amber)] px-1.5 text-[11px] font-semibold text-[var(--spruce-950)] tabular-nums">
                          {item.badge}
                        </span>
                      ) : null}
                    </>
                  )}
                </NavLink>
              </li>
            );
          })}
        </ul>

        {/* Secondary architectural note inside sidebar */}
        <div className="mt-8 rounded-[var(--radius-lg)] border border-[var(--spruce-border)] bg-[var(--spruce-900)] p-3.5">
          <div className="flex items-center gap-2 text-[12.5px] font-medium text-[var(--ink-on-dark)]">
            <BarChart3 className="h-3.5 w-3.5 shrink-0 text-[var(--amber)]" aria-hidden="true" />
            <span>Submission policy</span>
          </div>
          <p className="mt-1.5 text-[12px] leading-relaxed text-[var(--ink-on-dark-subtle)]">
            {user?.role === 'admin'
              ? 'Group assignments require one member to submit and the group leader to acknowledge.'
              : 'One active group per course. Upload to OneDrive before recording submission.'}
          </p>
        </div>
      </nav>

      {/* Signed-in identity footer */}
      {user ? (
        <div className="shrink-0 border-t border-[var(--spruce-border)] p-3">
          <div className="flex items-center gap-2.5 rounded-[var(--radius-md)] px-2 py-2">
            <Avatar name={user.fullName} color={user.avatarColor} size="md" />
            <div className="min-w-0 flex-1">
              <div className="truncate text-[13.5px] font-medium text-[var(--ink-on-dark)]">
                {user.fullName}
              </div>
              <div className="truncate text-[12px] text-[var(--ink-on-dark-subtle)]">
                {user.role === 'admin' ? (
                  'Professor (Admin)'
                ) : (
                  <span className="font-code">{user.studentId}</span>
                )}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="press-scale mt-1 flex w-full items-center gap-2 rounded-[var(--radius-md)] px-3 py-2 text-[13px] font-medium text-[var(--ink-on-dark-muted)] hover:bg-[var(--spruce-850)] hover:text-[var(--ink-on-dark)] cursor-pointer"
          >
            <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
            Sign out
          </button>
        </div>
      ) : null}
    </div>
  );

  return (
    <div className="flex min-h-[100dvh] w-full bg-[var(--canvas)]">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      {/* Desktop persistent fixed sidebar (stays pinned even when Radix modals lock body scroll) */}
      <aside className="fixed inset-y-0 left-0 z-[var(--z-sticky)] hidden w-[252px] border-r border-[var(--spruce-border)] lg:block">
        {sidebarContent}
      </aside>

      {/* Mobile slide-over drawer */}
      {mobileOpen ? (
        <div className="fixed inset-0 z-[var(--z-sidebar)] lg:hidden" role="dialog" aria-modal="true" aria-label="Navigation menu">
          <div
            className="absolute inset-0 bg-[var(--spruce-scrim)] backdrop-blur-[2px]"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="safe-pb relative h-full w-[264px] max-w-[82vw] shadow-2xl">
            {sidebarContent}
          </aside>
        </div>
      ) : null}

      {/* Main warm off-white workspace */}
      <div className="flex min-w-0 flex-1 flex-col lg:pl-[252px]">
        {/* Compact mobile top bar */}
        <header className="safe-pt sticky top-0 z-[var(--z-sticky)] flex min-h-14 items-center justify-between border-b border-[var(--spruce-border)] bg-[var(--spruce-950)] px-4 text-[var(--ink-on-dark)] lg:hidden">
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-[var(--radius-md)] text-[var(--ink-on-dark)] hover:bg-[var(--spruce-850)] cursor-pointer"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>
            <CampusMark className="h-6 w-6" />
            <span className="truncate font-display text-[14.5px] font-semibold">Joineazy Campus</span>
          </div>
          {user ? <ProfileMenu user={user} onLogout={handleLogout} /> : null}
        </header>

        <main id="main-content" className="safe-pb mx-auto w-full max-w-[1320px] flex-1 pb-12 focus:outline-none" tabIndex={-1}>
          <Outlet />
        </main>
      </div>
    </div>
  );
}
