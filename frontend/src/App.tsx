/**
 * Root router, role guards obeying the server's redirectTo, MotionConfig, lazy routes,
 * and single global Sonner Toaster mounted outside modals/layouts.
 */
import * as React from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { MotionConfig } from 'motion/react';
import { Toaster } from 'sonner';
import { AppShell } from '@/components/layout/AppShell';
import { CardSkeleton } from '@/components/ui/states';
import { apiRequest } from '@/lib/api';
import { useAuthStore } from '@/store/authStore';
import type { Group, UserRole } from '@/types';

const AuthPage = React.lazy(() =>
  import('@/features/auth/AuthPage').then((m) => ({ default: m.AuthPage }))
);
const StudentDashboardPage = React.lazy(() =>
  import('@/features/student/StudentDashboardPage').then((m) => ({
    default: m.StudentDashboardPage,
  }))
);
const StudentCoursePage = React.lazy(() =>
  import('@/features/student/StudentCoursePage').then((m) => ({
    default: m.StudentCoursePage,
  }))
);
const StudentAssignmentPage = React.lazy(() =>
  import('@/features/student/StudentAssignmentPage').then((m) => ({
    default: m.StudentAssignmentPage,
  }))
);
const StudentProgressPage = React.lazy(() =>
  import('@/features/student/StudentProgressPage').then((m) => ({
    default: m.StudentProgressPage,
  }))
);
const GroupsPage = React.lazy(() =>
  import('@/features/groups/GroupsPage').then((m) => ({ default: m.GroupsPage }))
);
const ProfessorDashboardPage = React.lazy(() =>
  import('@/features/professor/ProfessorDashboardPage').then((m) => ({
    default: m.ProfessorDashboardPage,
  }))
);
const ProfessorCoursePage = React.lazy(() =>
  import('@/features/professor/ProfessorCoursePage').then((m) => ({
    default: m.ProfessorCoursePage,
  }))
);
const AdminOverviewPage = React.lazy(() =>
  import('@/features/admin/AdminOverviewPage').then((m) => ({ default: m.AdminOverviewPage }))
);
const AdminSubmissionsPage = React.lazy(() =>
  import('@/features/admin/AdminSubmissionsPage').then((m) => ({
    default: m.AdminSubmissionsPage,
  }))
);

function RouteFallback() {
  return (
    <div className="px-5 py-8 sm:px-8">
      <CardSkeleton rows={3} />
    </div>
  );
}

function ProtectedShell({
  allowedRole,
  pendingInviteCount,
}: {
  allowedRole: UserRole;
  pendingInviteCount: number;
}) {
  const location = useLocation();
  const user = useAuthStore((s) => s.user);
  const redirectTo = useAuthStore((s) => s.redirectTo);
  const initializing = useAuthStore((s) => s.initializing);

  if (initializing) {
    return (
      <div className="flex min-h-[100dvh] items-center justify-center bg-[var(--canvas)] text-[14px] text-[var(--ink-muted)]">
        Loading workspace…
      </div>
    );
  }

  if (!user || !redirectTo) {
    const next = `${location.pathname}${location.search}`;
    const loginUrl =
      next && next !== '/' ? `/login?next=${encodeURIComponent(next)}` : '/login';
    return <Navigate to={loginUrl} replace />;
  }

  // Visiting a route for the wrong role redirects strictly to server-assigned redirectTo.
  if (user.role !== allowedRole) {
    return <Navigate to={redirectTo} replace />;
  }

  return <AppShell pendingInviteCount={pendingInviteCount} />;
}

function PublicOnly({ children }: { children: React.ReactNode }) {
  const user = useAuthStore((s) => s.user);
  const redirectTo = useAuthStore((s) => s.redirectTo);
  const initializing = useAuthStore((s) => s.initializing);
  if (initializing) return null;
  if (user && redirectTo) {
    return <Navigate to={redirectTo} replace />;
  }
  return <>{children}</>;
}

function RootRedirect() {
  const redirectTo = useAuthStore((s) => s.redirectTo);
  const initializing = useAuthStore((s) => s.initializing);
  if (initializing) return null;
  return <Navigate to={redirectTo ?? '/login'} replace />;
}

export function App() {
  const hydrate = useAuthStore((s) => s.hydrate);
  const user = useAuthStore((s) => s.user);
  const [pendingInvites, setPendingInvites] = React.useState(0);

  React.useEffect(() => {
    hydrate();
  }, [hydrate]);

  React.useEffect(() => {
    if (!user || user.role !== 'student') {
      setPendingInvites(0);
      return;
    }
    let active = true;
    apiRequest<{ groups: Group[] }>('/groups')
      .then((res) => {
        if (active) setPendingInvites(res.groups.filter((g) => g.myStatus === 'invited').length);
      })
      .catch(() => {
        if (active) setPendingInvites(0);
      });
    return () => {
      active = false;
    };
  }, [user]);

  return (
    <MotionConfig reducedMotion="user">
      <BrowserRouter>
        <React.Suspense fallback={<RouteFallback />}>
          <Routes>
            <Route
              path="/login"
              element={
                <PublicOnly>
                  <AuthPage mode="login" />
                </PublicOnly>
              }
            />
            <Route
              path="/register"
              element={
                <PublicOnly>
                  <AuthPage mode="register" />
                </PublicOnly>
              }
            />

            {/* Student workspace */}
            <Route element={<ProtectedShell allowedRole="student" pendingInviteCount={pendingInvites} />}>
              <Route path="/student" element={<StudentDashboardPage />} />
              <Route path="/student/courses/:id" element={<StudentCoursePage onInvitesChanged={setPendingInvites} />} />
              <Route path="/student/assignments/:id" element={<StudentAssignmentPage />} />
              <Route path="/student/groups" element={<GroupsPage onInvitesChanged={setPendingInvites} />} />
              <Route path="/student/progress" element={<StudentProgressPage />} />
              {/* Round 1 URL compatibility */}
              <Route path="/assignments" element={<Navigate to="/student" replace />} />
              <Route path="/groups" element={<Navigate to="/student/groups" replace />} />
              <Route path="/progress" element={<Navigate to="/student/progress" replace />} />
            </Route>

            {/* Professor workspace */}
            <Route element={<ProtectedShell allowedRole="admin" pendingInviteCount={0} />}>
              <Route path="/professor" element={<ProfessorDashboardPage />} />
              <Route path="/professor/courses/:id" element={<ProfessorCoursePage />} />
              <Route path="/professor/overview" element={<AdminOverviewPage />} />
              <Route path="/professor/submissions" element={<AdminSubmissionsPage />} />
              {/* Round 1 URL compatibility */}
              <Route path="/admin" element={<Navigate to="/professor" replace />} />
              <Route path="/admin/assignments" element={<Navigate to="/professor" replace />} />
              <Route path="/admin/submissions" element={<Navigate to="/professor/submissions" replace />} />
            </Route>

            <Route path="*" element={<RootRedirect />} />
          </Routes>
        </React.Suspense>
      </BrowserRouter>

      <Toaster
        position="bottom-right"
        richColors
        offset={24}
        mobileOffset={16}
        toastOptions={{
          style: {
            fontFamily: 'var(--font-sans)',
            borderRadius: '10px',
          },
        }}
      />
    </MotionConfig>
  );
}

export default App;
